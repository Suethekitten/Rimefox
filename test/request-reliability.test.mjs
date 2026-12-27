// 请求可靠性回归：真实 background.js + 假 fetch / 假存储。
// 覆盖：429 重试与 rateLimited/errorCode 契约、Retry-After、5xx 指数退避、统一 deadline、
// 普通整页翻译的独立按 tabId 预算（请求 / 字符 / session 持久化 / 读失败失败关闭 / 缓存与字幕隔离）。
// 运行：node test/request-reliability.test.mjs
import assert from 'node:assert/strict';

import { makeArea } from './_fake-storage.mjs';
import { getConfig } from '../lib/config.js';
import {
  RETRY_POLICY,
  PAGE_BUDGET,
  pageBudgetUrlKey,
  createPageBudgetState,
  syncPageBudgetUrl,
  pageBudgetReserve,
  pageBudgetSettle
} from '../lib/retry.js';
import { CHAT_DEADLINE_MS } from '../lib/provider.js';

let pass = 0;
let fail = 0;
async function t(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    fail += 1;
    console.log('  ✗ ' + name + '\n      ' + (err && err.stack ? err.stack.split('\n').slice(0, 3).join('\n      ') : err));
  }
}

const localArea = makeArea({ clone: true });
const sessionArea = makeArea({ clone: true });
let listener = null;
let tabRemovedListener = null;
globalThis.chrome = {
  storage: { local: localArea, session: sessionArea, onChanged: { addListener() {} } },
  runtime: {
    onMessage: { addListener(fn) { listener = fn; } },
    onStartup: { addListener() {} },
    onInstalled: { addListener() {} },
    lastError: undefined,
    sendMessage: async () => ({ ok: true }),
    openOptionsPage() {}
  },
  tabs: { onRemoved: { addListener(fn) { tabRemovedListener = fn; } }, sendMessage: async () => {}, query: async () => [] },
  commands: { onCommand: { addListener() {} } },
  contextMenus: { onClicked: { addListener() {} }, removeAll(cb) { if (cb) cb(); }, create() {} },
  scripting: { executeScript: async () => [], insertCSS: async () => {} }
};

let handler = null;
let calls = [];
function okResponse(texts) {
  return Response.json({
    choices: [{
      message: { content: JSON.stringify(texts.map((one) => 'English translation of ' + one)) },
      finish_reason: 'stop'
    }]
  });
}
globalThis.fetch = async function (url, init) {
  const body = JSON.parse(init.body);
  const texts = JSON.parse(body.messages[1].content);
  const rec = { texts: texts.slice(), at: Date.now(), init };
  calls.push(rec);
  if (handler) return handler(rec, calls.length, init);
  return okResponse(texts);
};

await localArea.set({
  config: {
    _v: 99,
    currentProvider: 'deepseek',
    providerConfig: { deepseek: { engine: 'openai', baseUrl: 'https://fake.local/v1', apiKey: 'sk-test', model: 'fake' } },
    targetLang: 'en',
    batchSize: 1,
    maxCharsPerBatch: 3000,
    concurrency: 2,
    privacyEnabled: false
  }
});

const bg = await import('../background.js');

function sendTranslate(texts, opts = {}) {
  const url = opts.url || 'https://example.com/article';
  const sender = opts.sender !== undefined
    ? opts.sender
    : { url, tab: { id: opts.tabId === undefined ? 900 : opts.tabId, url } };
  const msg = { type: 'translate', texts, target: 'en', style: 'plain', ...(opts.msg || {}) };
  if (opts.noCache !== false) msg.noCache = true;
  return new Promise((resolve) => listener(msg, sender, resolve));
}
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

function savePolicy(obj, patch) {
  const saved = { ...obj };
  Object.assign(obj, patch);
  return () => Object.assign(obj, saved);
}

console.log('\n[限流：Retry-After / 退避 / 契约]');

await t('429 耗尽重试：rateLimited:true + retryAfterMs + errorCode rate_limited，且不暂停鉴权', async () => {
  const restore = savePolicy(RETRY_POLICY, { attempts: 3, baseMs: 1, maxMs: 4 });
  try {
    calls = [];
    handler = () => new Response('{"error":{"message":"too many requests"}}', {
      status: 429,
      headers: { 'content-type': 'application/json', 'retry-after': '0' }
    });
    const res = await sendTranslate(['Rate limited sentence one.'], { tabId: 901 });
    assert.equal(calls.length, 3, '最多尝试 3 次');
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'rate_limited');
    assert.equal(res.rateLimited, true);
    assert.ok(res.retryAfterMs >= 1000, 'retryAfterMs: ' + res.retryAfterMs);
    assert.equal(res.error, '接口限流，已暂停自动重试，请稍后再试（约 1 秒）');
    assert.deepEqual(res.results, [null]);
    const cfg = await getConfig();
    assert.equal(cfg.authPaused, false, '429 不能被当成 Key 失效');
  } finally {
    handler = null;
    restore();
  }
});

await t('429 两次后成功：后台内部退避重试成功，不把 rateLimited 传给 content', async () => {
  const restore = savePolicy(RETRY_POLICY, { attempts: 3, baseMs: 1, maxMs: 4 });
  try {
    calls = [];
    handler = (rec, n) => n < 3
      ? new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } })
      : okResponse(rec.texts);
    const res = await sendTranslate(['Recovered after rate limit.'], { tabId: 902 });
    assert.equal(calls.length, 3);
    assert.equal(res.ok, true);
    assert.equal(res.results[0], 'English translation of Recovered after rate limit.');
    assert.equal(res.rateLimited, undefined);
    assert.equal(res.errorCode, '');
    assert.equal(res.error, '');
  } finally {
    handler = null;
    restore();
  }
});

await t('尊重 Retry-After 秒数：第一次 429 后按 1 秒等待再重试', async () => {
  const restore = savePolicy(RETRY_POLICY, { attempts: 3, baseMs: 1, maxMs: 4 });
  try {
    calls = [];
    handler = (rec, n) => n === 1
      ? new Response('slow down', { status: 429, headers: { 'retry-after': '1' } })
      : okResponse(rec.texts);
    const res = await sendTranslate(['Wait for Retry-After.'], { tabId: 903 });
    assert.equal(res.ok, true);
    assert.equal(calls.length, 2);
    const gap = calls[1].at - calls[0].at;
    assert.ok(gap >= 900, '两次请求间隔应尊重 Retry-After 1s：' + gap + 'ms');
    assert.ok(gap < 3000, '不应等待过久：' + gap + 'ms');
  } finally {
    handler = null;
    restore();
  }
});

await t('5xx 指数退避（关闭抖动以便断言）：第二次等待明显长于第一次', async () => {
  const restore = savePolicy(RETRY_POLICY, { attempts: 3, baseMs: 40, maxMs: 200, jitterRatio: 0 });
  try {
    calls = [];
    handler = (rec, n) => n < 3 ? new Response('server error', { status: 503 }) : okResponse(rec.texts);
    const res = await sendTranslate(['Server error retry.'], { tabId: 904 });
    assert.equal(res.ok, true);
    assert.equal(calls.length, 3);
    const gap1 = calls[1].at - calls[0].at;
    const gap2 = calls[2].at - calls[1].at;
    assert.ok(gap1 >= 30, '第一次退避约 40ms：' + gap1);
    assert.ok(gap2 >= 65, '第二次退避约 80ms：' + gap2);
    assert.ok(gap2 > gap1, '应指数增长：' + gap1 + ' → ' + gap2);
  } finally {
    handler = null;
    restore();
  }
});

console.log('\n[统一 deadline]');

await t('整条 translate 使用统一 deadline：悬挂 fetch 到点中止且不再重试', async () => {
  const savedDeadline = bg.TRANSLATE_LIMITS.deadlineMs;
  bg.TRANSLATE_LIMITS.deadlineMs = 80;
  try {
    calls = [];
    handler = (rec, n, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const started = Date.now();
    const res = await sendTranslate(['Hanging request until deadline.'], { tabId: 905 });
    const elapsed = Date.now() - started;
    assert.equal(calls.length, 1, '到点后不再重试');
    assert.equal(res.ok, false);
    assert.deepEqual(res.results, [null]);
    assert.match(String(res.error), /截止时间/);
    assert.equal(res.errorCode, '');
    assert.ok(elapsed < 1500, '不能等到 60s 空闲超时：' + elapsed + 'ms');
  } finally {
    handler = null;
    bg.TRANSLATE_LIMITS.deadlineMs = savedDeadline;
  }
});

console.log('\n[普通整页 / 阅读器两层付费预算]');

await t('默认阈值：网页 180 / 24 万字，标签页 720 / 96 万字，无永久累计上限', async () => {
  assert.equal(PAGE_BUDGET.windowMs, 5 * 60 * 1000);
  assert.equal(PAGE_BUDGET.windowRequests, 180);
  assert.equal(PAGE_BUDGET.windowChars, 240000);
  assert.equal(PAGE_BUDGET.tabWindowRequests, 720);
  assert.equal(PAGE_BUDGET.tabWindowChars, 960000);
  assert.equal('tabRequests' in PAGE_BUDGET, false, '取消永久累计上限');
  assert.equal('tabChars' in PAGE_BUDGET, false, '取消永久累计字符上限');
});

await t('按当前网页卡请求数：窗口用尽返回 budget_exhausted + scope=page + 等待时间；标签页间隔离、字幕预算独立', async () => {
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 3, windowChars: 1000000, tabWindowRequests: 1000, tabWindowChars: 1000000 });
  try {
    calls = [];
    const tabId = 910;
    const r1 = await sendTranslate(['Budget line one.'], { tabId, url: 'https://example.com/p1' });
    const r2 = await sendTranslate(['Budget line two.'], { tabId, url: 'https://example.com/p1' });
    const r3 = await sendTranslate(['Budget line three.'], { tabId, url: 'https://example.com/p1' });
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    assert.equal(r3.ok, false);
    assert.equal(r3.errorCode, 'budget_exhausted');
    assert.equal(r3.budgetScope, 'page');
    assert.ok(r3.budgetRetryAfterMs > 0, '应给出预计等待时间');
    assert.match(r3.error, /^当前网页翻译请求已达上限，已暂停自动翻译（约 \d+ (秒|分钟)后自动继续，切换网页可立即翻译）$/);
    assert.deepEqual(r3.results, [null]);
    assert.equal(calls.length, 2, '超限后不继续发请求');

    await settle(30);
    const saved = (await sessionArea.get('page-budget:' + tabId))['page-budget:' + tabId];
    assert.equal(saved.v, 2);
    assert.match(saved.pageKey, /^h1:[0-9a-f]{32}$/, '只存网址摘要，不存原文');
    assert.equal(JSON.stringify(saved).includes('example.com'), false, '持久化里不能含原始 URL');
    assert.equal(saved.page.win.length, 2);
    assert.equal(saved.tab.win.length, 2);
    assert.equal(Object.keys(await sessionArea.get('subtitle-budget:' + tabId)).length, 0, '普通请求不写字幕账本');

    const other = await sendTranslate(['Another tab has its own allowance.'], { tabId: 911, url: 'https://example.com/p1' });
    assert.equal(other.ok, true);
    assert.equal(calls.length, 3);

    const subtitle = await sendTranslate(['Subtitle line with independent budget.'], {
      sender: { url: 'https://www.bilibili.com/video/BV1xx411c7mD', tab: { id: tabId, url: 'https://www.bilibili.com/video/BV1xx411c7mD' } },
      msg: { cacheScope: 'bilibili|BV1xx411c7mD:1|en-id:en-US|en-US' }
    });
    assert.equal(subtitle.ok, true, '字幕预算与普通预算互不挪用');
    assert.equal(calls.length, 4);
    await settle(30);
    const afterSubtitle = (await sessionArea.get('page-budget:' + tabId))['page-budget:' + tabId];
    assert.equal(afterSubtitle.tab.win.length, 2, '字幕请求不记普通页面账本');
  } finally {
    handler = null;
    restore();
  }
});

await t('换网页（含不同 ? 参数 / SPA 切网址）立即重置网页层；刷新同网址 / 仅改 # 不重置；反复跳转仍由标签页层拦住', async () => {
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 3, windowChars: 1000000, tabWindowRequests: 5, tabWindowChars: 1000000 });
  try {
    calls = [];
    const tabId = 912;
    // 网页 1 用完（2 次实际 HTTP + 预留 2 > 3）
    assert.equal((await sendTranslate(['HN post 1 line 1.'], { tabId, url: 'https://news.ycombinator.com/item?id=100' })).ok, true);
    assert.equal((await sendTranslate(['HN post 1 line 2.'], { tabId, url: 'https://news.ycombinator.com/item?id=100' })).ok, true);
    // 刷新同一网址 & 只改 # 锚点：都不重新计数，仍然被网页层拦住
    const reload = await sendTranslate(['HN post 1 reload.'], { tabId, url: 'https://news.ycombinator.com/item?id=100' });
    assert.equal(reload.errorCode, 'budget_exhausted');
    assert.equal(reload.budgetScope, 'page');
    const hashOnly = await sendTranslate(['HN post 1 hash.'], { tabId, url: 'https://news.ycombinator.com/item?id=100#comment42' });
    assert.equal(hashOnly.errorCode, 'budget_exhausted');
    assert.equal(hashOnly.budgetScope, 'page');
    assert.equal(calls.length, 2);

    // 换到只有 ?id= 不同的新帖子：网页层立即重置，可立即翻译
    const post2a = await sendTranslate(['HN post 2 line 1.'], { tabId, url: 'https://news.ycombinator.com/item?id=200' });
    const post2b = await sendTranslate(['HN post 2 line 2.'], { tabId, url: 'https://news.ycombinator.com/item?id=200' });
    assert.equal(post2a.ok, true);
    assert.equal(post2b.ok, true);
    assert.equal(calls.length, 4);

    // 再切到新帖子：网页层已重置（0），但标签页层已用 4 次，再预留 2 次 > 5 → 被标签页总上限拦住
    const post3 = await sendTranslate(['HN post 3 hits tab cap.'], { tabId, url: 'https://news.ycombinator.com/item?id=300' });
    assert.equal(post3.ok, false);
    assert.equal(post3.errorCode, 'budget_exhausted');
    assert.equal(post3.budgetScope, 'tab');
    assert.ok(post3.budgetRetryAfterMs > 0);
    assert.match(post3.error, /^当前标签页翻译请求已达上限，已暂停自动翻译（约 \d+ (秒|分钟)后自动继续）$/);
    assert.equal(calls.length, 4);
  } finally {
    restore();
  }
});

await t('同一标签页连续翻译 10 个普通网页，不触发额度错误', async () => {
  calls = [];
  const tabId = 913;
  for (let p = 1; p <= 10; p += 1) {
    for (let k = 1; k <= 3; k += 1) {
      const res = await sendTranslate([`Page ${p} paragraph ${k}.`], { tabId, url: `https://example.com/site-${p}/article` });
      assert.equal(res.ok, true, `page ${p} para ${k} should succeed`);
    }
  }
  assert.equal(calls.length, 30);
});

await t('iframe 计入顶层网页额度，不能各算一份，也不能绕过顶层网页层限制', async () => {
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 3, windowChars: 1000000, tabWindowRequests: 100, tabWindowChars: 1000000 });
  try {
    calls = [];
    const tabId = 914;
    const topUrl = 'https://parent.example/doc';
    assert.equal((await sendTranslate(['Top line 1.'], { sender: { frameId: 0, url: topUrl, tab: { id: tabId, url: topUrl } } })).ok, true);
    assert.equal((await sendTranslate(['Iframe line 1.'], { sender: { frameId: 5, url: 'https://widget.other/frame', tab: { id: tabId, url: topUrl } } })).ok, true);
    // 顶层与 iframe 已共用 2 次，此时网页层已满；不同 iframe URL 仍归属顶层网址，必须被拦住
    const blocked = await sendTranslate(['Second iframe line.'], { sender: { frameId: 9, url: 'https://another.widget/embed', tab: { id: tabId, url: topUrl } } });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.errorCode, 'budget_exhausted');
    assert.equal(blocked.budgetScope, 'page');
    assert.equal(calls.length, 2);
  } finally {
    restore();
  }
});

await t('单标签页累计超过 1800 次后，滑窗滑过仍能恢复翻译（无永久累计封顶）', async () => {
  const pageKey = pageBudgetUrlKey('https://example.com/long-lived');
  const state = createPageBudgetState(0, null, pageKey);
  const rule = { windowMs: 1000, windowRequests: 180, windowChars: 240000, tabWindowRequests: 720, tabWindowChars: 960000 };
  let total = 0;
  // 跑 12 个滑窗 × 160 次 = 1920 次（> 1800），每个滑窗滑过都能恢复
  for (let w = 0; w < 12; w += 1) {
    const now = w * 1100;
    for (let i = 0; i < 160; i += 1) {
      const res = pageBudgetReserve(state, now, { requests: 1, chars: 50 }, rule);
      assert.equal(res.ok, true, `window ${w} req ${i} should succeed`);
      pageBudgetSettle(state, res.entry, 1, now);
      total += 1;
    }
  }
  assert.ok(total > 1800, '累计已超 1800 次：' + total);
  // 下一窗口依然可以继续
  const next = pageBudgetReserve(state, 13 * 1100, { requests: 1, chars: 50 }, rule);
  assert.equal(next.ok, true, '滑窗过后恢复翻译');
});

await t('按字符数卡预算：单条超过窗口字符上限时不发请求', async () => {
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 1000, windowChars: 5, tabWindowRequests: 1000, tabWindowChars: 1000 });
  try {
    calls = [];
    const res = await sendTranslate(['Longer than five characters.'], { tabId: 915, url: 'https://example.com/chars' });
    assert.equal(calls.length, 0);
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'budget_exhausted');
    assert.equal(res.budgetScope, 'page');
    assert.equal(res.budgetRetryAfterMs, 0, '单条超过整窗字符上限，等待滑窗也不能满足');
    assert.equal(res.error, '当前网页翻译请求已达上限，已暂停自动翻译');
  } finally {
    restore();
  }
});

await t('session 里已耗尽的两层账本（模拟 SW 重启）：同页拦住网页层、换页仍拦住标签页层；关标签页后两层一起清掉', async () => {
  const tabId = 920;
  const now = Date.now();
  const urlA = 'https://example.com/sw-a';
  const urlB = 'https://example.com/sw-b';
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 3, windowChars: 1000000, tabWindowRequests: 4, tabWindowChars: 1000000 });
  try {
    await sessionArea.set({
      ['page-budget:' + tabId]: {
        v: 2,
        pageKey: pageBudgetUrlKey(urlA),
        page: { at: now, win: [{ t: now, r: 1, c: 20 }, { t: now, r: 1, c: 20 }] },
        tab: { at: now, win: [{ t: now, r: 1, c: 20 }, { t: now, r: 1, c: 20 }, { t: now, r: 1, c: 20 }] }
      }
    });
    calls = [];
    // 同页（urlA）：page 有 2（2+2>3）且 tab 有 3（3+2>4）→ tab 优先拦截
    const same = await sendTranslate(['Persisted same page.'], { tabId, url: urlA });
    assert.equal(calls.length, 0);
    assert.equal(same.errorCode, 'budget_exhausted');
    assert.equal(same.budgetScope, 'tab');

    // 换页（urlB）：page 清零，但 tab 仍有 3（3+2>4）→ 仍被标签页层拦住
    const otherPage = await sendTranslate(['Persisted new page.'], { tabId, url: urlB });
    assert.equal(calls.length, 0);
    assert.equal(otherPage.errorCode, 'budget_exhausted');
    assert.equal(otherPage.budgetScope, 'tab');

    // 关闭标签页：清掉内存和 session 里的两层账本
    tabRemovedListener(tabId);
    await settle(20);
    assert.equal(Object.keys(await sessionArea.get('page-budget:' + tabId)).length, 0, '关标签页后清掉 session 账本');
    const fresh = await sendTranslate(['Fresh after tab closed.'], { tabId, url: urlB });
    assert.equal(fresh.ok, true);
    assert.equal(calls.length, 1);
  } finally {
    restore();
  }
});

await t('预算耗尽时缓存结果照常返回，只有未命中的部分失败', async () => {
  calls = [];
  const seed = 'Cache seed sentence about budgets.';
  const first = await sendTranslate([seed], { tabId: 925, noCache: false, url: 'https://example.com/cache' });
  assert.equal(first.ok, true);
  assert.equal(calls.length, 1);
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 0, windowChars: 0, tabWindowRequests: 100, tabWindowChars: 100000 });
  try {
    const res = await sendTranslate([seed, 'Uncached sentence at the budget limit.'], { tabId: 925, noCache: false, url: 'https://example.com/cache' });
    assert.equal(res.ok, true);
    assert.equal(res.results[0], 'English translation of ' + seed);
    assert.equal(res.results[1], null);
    assert.equal(res.errorCode, 'budget_exhausted');
    assert.equal(calls.length, 1, '缓存命中和未命中都不再发 HTTP');
  } finally {
    restore();
  }
});

await t('账本读失败：失败关闭（零 HTTP、budget_exhausted），恢复后正常重读', async () => {
  const tabId = 930;
  const key = 'page-budget:' + tabId;
  const read = sessionArea.get;
  sessionArea.get = async (keys) => {
    if (keys === key) throw new Error('injected storage failure');
    return read(keys);
  };
  calls = [];
  try {
    const res = await sendTranslate(['Ledger unavailable.'], { tabId });
    assert.equal(calls.length, 0);
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'budget_exhausted');
    assert.match(String(res.error), /暂时无法读取本页翻译额度/);
  } finally {
    sessionArea.get = read;
  }
  const res2 = await sendTranslate(['Ledger back online.'], { tabId });
  assert.equal(res2.ok, true);
  assert.equal(calls.length, 1);
});

await t('没有 tabId 的可信调用（弹窗随手翻译）豁免，不受页面窗口上限影响', async () => {
  const restore = savePolicy(PAGE_BUDGET, { windowRequests: 1, windowChars: 5 });
  try {
    calls = [];
    const popup = { url: 'chrome-extension://mock-extension/popup/index.html' };
    const a = await sendTranslate(['Popup sentence one.'], { sender: popup });
    const b = await sendTranslate(['Popup sentence two.'], { sender: popup });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(calls.length, 2);
  } finally {
    restore();
  }
});

console.log('\n[阅读器客户端超时]');

await t('EPUB / PDF 的客户端超时都不小于后台 180s deadline；超时返回结构化失败而不是永久挂起', async () => {
  const reader = await import('../lib/reader/translate.js');
  const pdf = await import('../lib/reader/pdf-translate.js');
  assert.ok(reader.READER_CLIENT_TIMEOUT_MS > CHAT_DEADLINE_MS, 'EPUB 客户端超时应大于后台 deadline');
  assert.ok(pdf.PDF_CLIENT_TIMEOUT_MS > CHAT_DEADLINE_MS, 'PDF 客户端超时应大于后台 deadline');
  assert.equal(reader.READER_CLIENT_TIMEOUT_MS, 190000);
  assert.equal(pdf.PDF_CLIENT_TIMEOUT_MS, 190000);

  // 假 chrome.runtime.sendMessage 不调用 callback（模拟 SW 被回收）
  const started = Date.now();
  const epubTimeout = await reader.sendMessage({ type: 'translate' }, 25);
  const pdfTimeout = await pdf.sendMessage({ type: 'translate' }, 25);
  assert.ok(Date.now() - started < 1500, '单测不能真的等 190s');
  assert.equal(epubTimeout.ok, false);
  assert.equal(epubTimeout.errorCode, 'client_timeout');
  assert.match(epubTimeout.error, /超时/);
  assert.deepEqual(epubTimeout.results, []);
  assert.equal(pdfTimeout.ok, false);
  assert.equal(pdfTimeout.errorCode, 'client_timeout');
  assert.match(pdfTimeout.error, /超时/);
});

await t('阅读器 sendMessage：正常回包直接返回；超时后晚到的 callback 被忽略；lastError 结构化失败', async () => {
  const reader = await import('../lib/reader/translate.js');
  const original = chrome.runtime.sendMessage;
  try {
    chrome.runtime.sendMessage = (msg, cb) => { cb({ ok: true, results: ['译文'] }); };
    const ok = await reader.sendMessage({ type: 'translate' }, 50);
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.results, ['译文']);

    let late = null;
    chrome.runtime.sendMessage = (msg, cb) => { late = cb; };
    const timed = await reader.sendMessage({ type: 'translate' }, 15);
    assert.equal(timed.errorCode, 'client_timeout');
    late({ ok: true, results: ['晚到'] }); // 不应改变已结算结果，也不应报错
    assert.equal(timed.ok, false);

    chrome.runtime.sendMessage = (msg, cb) => { cb(undefined); };
    chrome.runtime.lastError = undefined;
    const empty = await reader.sendMessage({ type: 'translate' }, 50);
    assert.equal(empty.ok, false);
    assert.equal(empty.error, 'empty response');
  } finally {
    chrome.runtime.sendMessage = original;
    chrome.runtime.lastError = undefined;
  }
});

await t('ReaderTranslator 收到 budget_exhausted / rate_limited 后暂停后续自动调度（不改变后台预算）', async () => {
  const reader = await import('../lib/reader/translate.js');
  const proto = reader.ReaderTranslator.prototype;
  const fake = { blockedUntil: 0 };
  proto.noteBackpressure.call(fake, { errorCode: 'budget_exhausted' });
  assert.ok(fake.blockedUntil > Date.now());
  assert.equal(proto.autoBlocked.call(fake), true);
  fake.blockedUntil = 0;
  proto.noteBackpressure.call(fake, { errorCode: 'rate_limited', retryAfterMs: 5000 });
  const until = fake.blockedUntil;
  assert.ok(until >= Date.now() + 4000 && until <= Date.now() + 6000);
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
