// 内容脚本限流 / 预算耗尽回归：
//   - 翻译响应带 rateLimited:true / errorCode:'rate_limited' / errorCode:'budget_exhausted' 时，
//     成功单元照常注入；失败单元计为失败，但不再进入 5/15/45 多轮自动退避，也不被下一次增量扫描重发；
//     源文本变化或用户明确重译后才重新收集。
//   - 超时 / 网络断等其它错误仍走原有 5s 退避重试。
//   - 字幕运行时同样封存终止性失败句（成功句照常显示），普通失败仍按 RETRY_MS 退避。
// 运行：node test/content-rate-limit.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);

function flush(rounds = 24) {
  return (async () => {
    for (let i = 0; i < rounds; i += 1) await new Promise((r) => setImmediate(r));
  })();
}

function fakeElement() {
  return {
    style: {},
    attrs: {},
    className: '',
    lang: '',
    nodeType: 1,
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    },
    getAttribute(k) {
      return k in this.attrs ? this.attrs[k] : null;
    },
    hasAttribute(k) {
      return k in this.attrs;
    },
    removeAttribute(k) {
      delete this.attrs[k];
    },
    appendChild() {},
    addEventListener() {}
  };
}

function makeTimers() {
  const timers = { now: 0, seq: 0, timeouts: new Map(), intervals: new Map(), log: [] };
  timers.setTimeout = (fn, ms) => {
    const id = ++timers.seq;
    const delay = Math.max(0, Number(ms) || 0);
    timers.timeouts.set(id, { fn, at: timers.now + delay, delay });
    timers.log.push({ kind: 'timeout', delay });
    return id;
  };
  timers.clearTimeout = (id) => timers.timeouts.delete(id);
  timers.setInterval = (fn, ms) => {
    const id = ++timers.seq;
    const delay = Math.max(1, Number(ms) || 1);
    timers.intervals.set(id, { fn, at: timers.now + delay, every: delay, delay });
    timers.log.push({ kind: 'interval', delay });
    return id;
  };
  timers.clearInterval = (id) => timers.intervals.delete(id);
  timers.advance = async (ms) => {
    const target = timers.now + ms;
    for (let guard = 0; guard < 10000; guard += 1) {
      let next = null;
      for (const [id, t] of timers.timeouts) {
        if (t.at <= target && (!next || t.at < next.at)) next = { kind: 'timeout', id, t };
      }
      for (const [id, t] of timers.intervals) {
        if (t.at <= target && (!next || t.at < next.at)) next = { kind: 'interval', id, t };
      }
      if (!next) break;
      timers.now = next.t.at;
      if (next.kind === 'timeout') {
        timers.timeouts.delete(next.id);
        next.t.fn();
      } else {
        next.t.at += next.t.every;
        next.t.fn();
      }
      await flush(6);
    }
    timers.now = target;
    await flush();
  };
  return timers;
}

async function boot({ config = {} } = {}) {
  const timers = makeTimers();
  const sent = [];
  const toasts = [];
  const page = { listener: null };
  const observers = [];
  const listeners = {};
  const cfg = { hasKey: true, targetLang: 'zh-CN', mode: 'dual', lazy: false, skipSameLang: false, batchSize: 10, concurrency: 1, ...config };
  const sandbox = {
    console,
    Promise,
    URL,
    __now: () => timers.now,
    setTimeout: (fn, ms) => timers.setTimeout(fn, ms),
    clearTimeout: (id) => timers.clearTimeout(id),
    setInterval: (fn, ms) => timers.setInterval(fn, ms),
    clearInterval: (id) => timers.clearInterval(id),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    MutationObserver: class {
      constructor(fn) {
        this.fn = fn;
        this.connected = false;
        this.opts = null;
        observers.push(this);
      }
      observe(target, opts) {
        this.connected = true;
        this.opts = opts || {};
      }
      disconnect() {
        this.connected = false;
      }
    },
    navigator: { platform: 'MacIntel', userAgent: '' },
    location: { href: 'https://example.com/a', hostname: 'example.com' },
    innerHeight: 800,
    scrollY: 0,
    addEventListener() {},
    removeEventListener() {},
    document: {
      documentElement: fakeElement(),
      body: fakeElement(),
      addEventListener(type, fn) {
        (listeners[type] || (listeners[type] = [])).push(fn);
      },
      removeEventListener(type, fn) {
        if (!listeners[type]) return;
        listeners[type] = listeners[type].filter((one) => one !== fn);
      },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: fakeElement
    },
    chrome: {
      runtime: {
        id: 'test',
        lastError: undefined,
        sendMessage(msg, cb) {
          sent.push(msg);
          let reply;
          if (msg.type === 'config:get') reply = { ok: true, config: JSON.parse(JSON.stringify(cfg)) };
          else if (msg.type === 'resume:get') reply = { ok: true, value: false };
          else reply = { ok: true };
          Promise.resolve().then(() => cb(reply));
        },
        onMessage: {
          addListener(fn) {
            page.listener = fn;
          }
        }
      }
    }
  };
  sandbox.window = sandbox;
  sandbox.top = sandbox;
  vm.createContext(sandbox);
  vm.runInContext('Date.now = function () { return __now(); };', sandbox);
  vm.runInContext(fs.readFileSync(new URL('content/core.js', root), 'utf8'), sandbox, { filename: 'core.js' });
  vm.runInContext(fs.readFileSync(new URL('lib/inline-protocol.js', root), 'utf8'), sandbox, { filename: 'inline-protocol.js' });
  vm.runInContext(fs.readFileSync(new URL('content/units.js', root), 'utf8'), sandbox, { filename: 'units.js' });
  const DT = sandbox.__DT;
  DT.restore = () => {};
  DT.reorderedCount = () => 0;
  DT.releaseReplaced = () => 0;
  DT.refreshStale = () => 0;
  DT.collectAll = () => [];
  DT.lastCollectFull = false;
  DT.collectPage = async (accept) => ({ units: DT.collectAll(accept), full: DT.lastCollectFull });
  DT.inject = () => true;
  DT.sourceChanged = () => false;
  DT.isOwnWrite = () => false;
  DT.toast = (text, duration) => { toasts.push({ text: String(text || ''), duration }); };
  vm.runInContext(fs.readFileSync(new URL('content/main.js', root), 'utf8'), sandbox, { filename: 'main.js' });
  await flush();
  return {
    sent,
    toasts,
    listeners,
    location: sandbox.location,
    config: cfg,
    DT,
    page,
    timers,
    observers,
    async message(msg) {
      let reply;
      page.listener(msg, {}, (r) => {
        reply = r;
      });
      await flush();
      return reply;
    }
  };
}

let pass = 0;
let fail = 0;
async function t(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    fail += 1;
    console.log('  ✗ ' + name + '\n      ' + (err && err.stack ? err.stack : err));
  }
}

const RETRY_DELAYS = [5000, 15000, 45000];

function makeUnit(text, index = 0) {
  return {
    el: { ...fakeElement(), isConnected: true, getBoundingClientRect: () => ({ width: 500, height: 20, top: 0, bottom: 20 }) },
    text,
    index,
    style: 'plain',
    sentences: []
  };
}

async function mainEnv() {
  const env = await boot();
  // 先把 boot 的 keepChromeState 延迟兜底定时器跑掉，之后的时间器日志只反映翻译运行。
  await env.timers.advance(5000);
  return env;
}

// 挂上和真实 DOM 引擎相同职责的最小替身：已成功注入的单元视为已处理、不再被收集。
function install(env, units, reply) {
  const injected = [];
  const asked = [];
  env.DT.collectAll = (accept) => {
    const out = [];
    for (const u of units) {
      if (u.done) continue; // 已成功注入的单元在真实 DOM 里会被 data-dt 跳过
      // 真实 DT.collectPage 每轮创建新的 unit 对象；这里复用对象时清掉上一轮尝试的临时状态。
      u.failed = false;
      u.terminalFailure = false;
      u.budgetFailure = false;
      u.__rect = null;
      u.slots = undefined;
      u.ali = undefined;
      if (accept && !accept(u)) continue;
      out.push(u);
    }
    return out;
  };
  env.DT.inject = (unit, text) => {
    injected.push(text);
    return true;
  };
  env.DT.send = async (msg) => {
    if (msg.type === 'config:get') return { ok: true, config: env.config };
    if (msg.type === 'resume:get') return { ok: true, value: false };
    if (msg.type === 'translate') {
      asked.push(msg);
      return reply(msg, asked.length);
    }
    return { ok: true };
  };
  return { injected, asked };
}

async function start(env) {
  await env.message({ type: 'dt:toggle' });
  await flush(30);
}

// 模拟一次全文档 DOM 变动：MutationObserver -> scheduleIncremental -> 600ms 防抖后的增量扫描。
async function rescan(env) {
  const observer = env.observers.find((o) => o.opts && o.opts.childList && o.connected);
  assert.ok(observer, '需要扫描观察器');
  const added = { nodeType: 1, hasAttribute: () => false };
  observer.fn([
    {
      type: 'childList',
      target: { nodeType: 1, closest: () => null },
      addedNodes: [added],
      removedNodes: []
    }
  ]);
  await env.timers.advance(700);
  await flush(30);
}

function retryTimers(env, fromLog) {
  return env.timers.log.slice(fromLog).filter((e) => e.kind === 'timeout' && RETRY_DELAYS.includes(e.delay));
}

console.log('\n[主页面翻译：限流 / 预算耗尽后停止自动重试]');

await t('rateLimited + rate_limited：同批成功单元照常显示，失败单元计数且不安排退避 / 不被增量扫描重发；文本变化后才重收', async () => {
  const env = await mainEnv();
  const units = [makeUnit('First English sentence.', 0), makeUnit('Second English sentence.', 1)];
  const { injected, asked } = install(env, units, (msg, n) => {
    if (n === 1) {
      return {
        ok: true,
        results: ['第一段译文。', null],
        rateLimited: true,
        retryAfterMs: 5000,
        errorCode: 'rate_limited',
        error: '请求过于频繁，请稍后再试'
      };
    }
    return { ok: true, results: msg.texts.map((text) => '译：' + text) };
  });
  const logFrom = env.timers.log.length;
  await start(env);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].texts.join('|'), 'First English sentence.|Second English sentence.');
  assert.deepEqual(injected, ['第一段译文。'], '成功单元照常注入');
  assert.equal(env.DT.state.translated, 1);
  assert.equal(env.DT.state.failed, 1, '失败单元计为失败');
  assert.equal(env.DT.state.skipped, 0);
  assert.equal(env.timers.timeouts.size, 0, '不安排 noteFailure 的 5/15/45 自动重试定时器，看门狗也已清理');
  assert.deepEqual(retryTimers(env, logFrom), [], '没有调度任何退避重试');

  await rescan(env);
  assert.equal(asked.length, 1, '下一次增量扫描不能立刻重发失败单元');
  assert.equal(env.DT.state.failed, 1);
  assert.equal(env.DT.state.translated, 1);
  assert.equal(env.timers.timeouts.size, 0, '增量扫描后也没有排退避');

  // 源文本变化：旧失败记录不再命中，重新收集并请求；这次成功
  units[1].text = 'Second English sentence changed.';
  await rescan(env);
  assert.equal(asked.length, 2, '文本变化后重新请求');
  assert.equal(asked[1].texts.join('|'), 'Second English sentence changed.');
  assert.ok(injected.includes('译：Second English sentence changed.'));
  assert.equal(env.DT.state.failed, 0, '成功后清掉失败计数');
  assert.equal(env.DT.state.translated, 2);
});

await t('budget_exhausted（无恢复时间）：整批失败计数但不自动重试；增量扫描不重发；用户明确重译才再次请求', async () => {
  const env = await mainEnv();
  const units = [makeUnit('Budgeted English sentence.', 0)];
  const { injected, asked } = install(env, units, (msg, n) => {
    if (n === 1) {
      return { ok: false, error: '当前网页翻译请求已达上限，已暂停自动翻译', errorCode: 'budget_exhausted', budgetScope: 'page', budgetRetryAfterMs: 0, results: [null], failed: 1 };
    }
    return { ok: true, results: ['额度恢复后的译文。'] };
  });
  const logFrom = env.timers.log.length;
  await start(env);
  assert.equal(asked.length, 1);
  assert.deepEqual(injected, []);
  assert.equal(env.DT.state.translated, 0);
  assert.equal(env.DT.state.skipped, 0, '失败不能算成跳过 / 已处理');
  assert.equal(env.DT.state.failed, 1);
  assert.equal(env.timers.timeouts.size, 0, '无恢复时间时不安排自动续翻定时器');
  assert.deepEqual(retryTimers(env, logFrom), []);

  await rescan(env);
  assert.equal(asked.length, 1, '下一次增量扫描不重发');
  assert.equal(env.DT.state.failed, 1);

  await env.message({ type: 'dt:retranslate' });
  await flush(30);
  assert.equal(asked.length, 2, '用户明确重译才重新请求');
  assert.deepEqual(injected, ['额度恢复后的译文。']);
  assert.equal(env.DT.state.failed, 0);
  assert.equal(env.DT.state.translated, 1);
});

await t('budget_exhausted（带恢复时间）：窗口滑过后自动续翻一次，只补未翻段落、已翻的不重复请求', async () => {
  const env = await mainEnv();
  const units = [makeUnit('Already translated sentence.', 0), makeUnit('Pending budget sentence.', 1)];
  const { injected, asked } = install(env, units, (msg, n) => {
    if (n === 1) {
      return {
        ok: true,
        results: ['已翻译的第一段。', null],
        errorCode: 'budget_exhausted',
        budgetScope: 'page',
        budgetRetryAfterMs: 4000,
        error: '当前网页翻译请求已达上限，已暂停自动翻译（约 4 秒后自动继续，切换网页可立即翻译）'
      };
    }
    return { ok: true, results: msg.texts.map((text) => '恢复后译：' + text) };
  });
  const logFrom = env.timers.log.length;
  await start(env);
  assert.equal(asked.length, 1);
  assert.deepEqual(injected, ['已翻译的第一段。']);
  assert.equal(env.DT.state.translated, 1);
  assert.equal(env.DT.state.failed, 1);
  assert.deepEqual(retryTimers(env, logFrom), [], '不走 5/15/45 退避');
  // 提示里带部分失败原因（网页额度）
  assert.ok(env.toasts.some((x) => /1 段失败（当前网页翻译请求已达上限/.test(x.text)), '部分失败提示应带原因：' + JSON.stringify(env.toasts));

  // 窗口未到：增量扫描不提前重发
  await rescan(env);
  assert.equal(asked.length, 1);

  // 等到恢复时间（4000 + 200ms）：自动续翻，只请求第 2 段，不重复请求第 1 段
  await env.timers.advance(4300);
  await flush(30);
  assert.equal(asked.length, 2, '额度恢复后自动续翻一次');
  assert.deepEqual(Array.from(asked[1].texts), ['Pending budget sentence.'], '已翻的段落不重复请求');
  assert.ok(injected.includes('恢复后译：Pending budget sentence.'));
  assert.equal(env.DT.state.failed, 0);
  assert.equal(env.DT.state.translated, 2);
});

await t('budget_exhausted 自动续翻：每个窗口最多触发一次，续翻仍受限时绝不循环重试', async () => {
  const env = await mainEnv();
  const units = [makeUnit('Still limited sentence.', 0)];
  const { asked } = install(env, units, () => ({
    ok: false,
    results: [null],
    errorCode: 'budget_exhausted',
    budgetScope: 'tab',
    budgetRetryAfterMs: 3000,
    error: '当前标签页翻译请求已达上限，已暂停自动翻译（约 3 秒后自动继续）'
  }));
  await start(env);
  assert.equal(asked.length, 1);

  await env.timers.advance(3300);
  await flush(30);
  assert.equal(asked.length, 2, '到期自动续翻一次');

  // 续翻仍然返回 budget_exhausted 后，不能再排定时器循环重试
  await env.timers.advance(20000);
  await flush(30);
  assert.equal(asked.length, 2, '每个窗口最多自动续翻一次，不能循环重试');
  assert.equal(env.timers.timeouts.size, 0);
});

await t('budget_exhausted 自动续翻到点时若正处于 running：延后补跑仍透传 isBudgetResume，完成后可再次自动续翻且提示去重已重置', async () => {
  const env = await mainEnv();
  const u1 = makeUnit('First window paragraph.', 0);
  const u2 = makeUnit('In-flight scroll paragraph.', 1);
  const u3 = makeUnit('Second window paragraph.', 2);
  let releaseInflight = null;
  const { asked } = install(env, [u1, u2, u3], (msg, n) => {
    if (n === 1) {
      return {
        ok: false,
        results: msg.texts.map(() => null),
        errorCode: 'budget_exhausted',
        budgetScope: 'page',
        budgetRetryAfterMs: 1000,
        error: '当前网页翻译请求已达上限，已暂停自动翻译（约 1 秒后自动继续，切换网页可立即翻译）'
      };
    }
    if (n === 2) {
      return new Promise((resolve) => {
        releaseInflight = () => resolve({ ok: true, results: msg.texts.map(() => '滚动译文。') });
      });
    }
    if (n === 3) {
      return { ok: true, results: msg.texts.map(() => '第一窗口恢复译文。') };
    }
    if (n === 4) {
      return {
        ok: false,
        results: msg.texts.map(() => null),
        errorCode: 'budget_exhausted',
        budgetScope: 'page',
        budgetRetryAfterMs: 1000,
        error: '当前网页翻译请求已达上限，已暂停自动翻译（约 1 秒后自动继续，切换网页可立即翻译）'
      };
    }
    return { ok: true, results: msg.texts.map(() => '第二窗口恢复译文。') };
  });

  // 第一轮仅收集 u1，命中预算上限，排 1200ms 恢复定时器
  const allUnits = [u1];
  const origCollect = env.DT.collectAll;
  env.DT.collectAll = (accept) => origCollect(accept).filter((u) => allUnits.includes(u));

  await start(env);
  assert.equal(asked.length, 1);

  // 400ms 时加入 u2 并触发增量扫描（1000ms 时发起在途请求），使其在 1200ms 恢复定时器到期时仍处于 running=true
  await env.timers.advance(400);
  allUnits.push(u2);
  await rescan(env); // 推进到 1100ms
  assert.ok(releaseInflight, '增量补译应当在途');
  assert.equal(asked.length, 2);

  // 推进到 1200ms 之后：恢复定时器到点时 running===true，应置 pendingBudgetResume=true 并设 dirty
  await env.timers.advance(200);
  assert.equal(asked.length, 2);

  // 释放在途请求：finally -> scheduleIncremental() -> 带着 isBudgetResume:true 补翻 u1 并成功重置 budgetResumeUsed
  releaseInflight();
  await flush(30);
  await env.timers.advance(800);
  await flush(30);
  assert.equal(asked.length, 3, '延后的自动续翻应补翻 u1');

  // u3 进入新窗口后再次触发 budget_exhausted：因上一轮恢复成功已重置 budgetResumeUsed，仍应自动续翻一次
  allUnits.push(u3);
  const beforeSecondBudgetToast = env.toasts.length;
  await rescan(env);
  assert.equal(asked.length, 4);
  assert.ok(env.toasts.slice(beforeSecondBudgetToast).some((x) => /当前网页翻译请求已达上限/.test(x.text)), '恢复后再次撞上限应重新提示一次');

  await env.timers.advance(1300);
  await flush(30);
  assert.equal(asked.length, 5, '重置后新窗口仍应自动续翻一次');
});

await t('RF-06：滚动静默补译首次失败提示一次（带原因），连续滚动不反复弹出同一提示', async () => {
  const env = await boot({ config: { lazy: true } });
  await env.timers.advance(5000);
  const u1 = makeUnit('Top visible paragraph.', 0);
  const u2 = makeUnit('Scrolled paragraph one.', 1);
  const u3 = makeUnit('Scrolled paragraph two.', 2);
  // 首屏只有 u1 在可视区，u2/u3 初始在远下方
  u2.el.getBoundingClientRect = () => ({ width: 500, height: 20, top: 5000, bottom: 5020 });
  u3.el.getBoundingClientRect = () => ({ width: 500, height: 20, top: 6000, bottom: 6020 });
  const units = [u1, u2, u3];
  install(env, units, (msg, n) => {
    if (n === 1) return { ok: true, results: ['首屏译文。'] };
    return {
      ok: false,
      results: msg.texts.map(() => null),
      rateLimited: true,
      retryAfterMs: 12000,
      errorCode: 'rate_limited',
      error: '接口限流，已暂停自动重试，请稍后再试（约 12 秒）'
    };
  });
  await start(env);
  const afterStartToasts = env.toasts.length;
  // 第一次滚动让 u2 进入视口 → 静默补译失败，应弹出一次带原因的提示
  u2.el.getBoundingClientRect = () => ({ width: 500, height: 20, top: 100, bottom: 120 });
  (env.listeners.scroll || []).forEach((fn) => fn());
  await env.timers.advance(500);
  await flush(30);
  const scrollToasts1 = env.toasts.slice(afterStartToasts);
  assert.equal(scrollToasts1.length, 1, '滚动补译首次失败应提示一次：' + JSON.stringify(scrollToasts1));
  assert.match(scrollToasts1[0].text, /接口限流/);

  // 第二次滚动让 u3 进入视口 → 同一类失败，不应再次弹出重复提示
  u3.el.getBoundingClientRect = () => ({ width: 500, height: 20, top: 200, bottom: 220 });
  (env.listeners.scroll || []).forEach((fn) => fn());
  await env.timers.advance(500);
  await flush(30);
  const scrollToasts2 = env.toasts.slice(afterStartToasts);
  assert.equal(scrollToasts2.length, 1, '连续滚动同类失败不反复弹出同一提示');
});

await t('仅 rateLimited:true（无 errorCode）与仅 errorCode:rate_limited（无 rateLimited 标志）都按终止性失败处理', async () => {
  const replies = [
    { ok: true, results: [null], rateLimited: true, retryAfterMs: 30000 },
    { ok: false, error: '请求过于频繁', errorCode: 'rate_limited', results: [null] }
  ];
  for (const reply of replies) {
    const env = await mainEnv();
    const units = [makeUnit('Rate limited sentence.', 0)];
    const { asked } = install(env, units, () => reply);
    const logFrom = env.timers.log.length;
    await start(env);
    assert.equal(asked.length, 1);
    assert.equal(env.DT.state.failed, 1, '失败计数');
    assert.equal(env.DT.state.skipped, 0);
    assert.equal(env.timers.timeouts.size, 0);
    assert.deepEqual(retryTimers(env, logFrom), []);
    await rescan(env);
    assert.equal(asked.length, 1, '不立即重发：' + JSON.stringify(reply));
  }
});

await t('超时 / 网络断等其它错误保持原退避：5s 后自动补扫重试，成功后清掉失败计数', async () => {
  const env = await mainEnv();
  const units = [makeUnit('Transient network failure sentence.', 0)];
  const { injected, asked } = install(env, units, (msg, n) => {
    if (n === 1) throw new Error('network down');
    return { ok: true, results: ['网络恢复后的译文。'] };
  });
  await start(env);
  assert.equal(asked.length, 1);
  assert.equal(env.DT.state.failed, 1);
  assert.equal(env.DT.state.translated, 0);
  const scheduled = [...env.timers.timeouts.values()].filter((t) => t.delay === 5000);
  assert.equal(scheduled.length, 1, '普通网络错误仍按 DT.nextRetry 安排 5s 退避');

  await env.timers.advance(5600); // 5s 退避定时器 + 600ms 增量防抖
  await flush(30);
  assert.equal(asked.length, 2, '5s 后自动补扫重试');
  assert.deepEqual(injected, ['网络恢复后的译文。']);
  assert.equal(env.DT.state.failed, 0);
  assert.equal(env.DT.state.translated, 1);
});

console.log('\n[字幕运行时：终止性失败句不再自动重试]');

// 字幕运行时工厂（无 location 时不创建页面实例 / interval），只测 pump 调度。
const subtitleSandbox = {
  console,
  Promise,
  URL,
  URLSearchParams,
  __DT: {
    log() {},
    toast() {},
    STYLE_IDS: ['plain', 'classical', 'catgirl'],
    state: {},
    subtitleSource: { take: () => null, replay() {} }
  }
};
subtitleSandbox.window = subtitleSandbox;
vm.createContext(subtitleSandbox);
for (const file of ['content/subtitles-core.js', 'content/subtitles.js']) {
  vm.runInContext(fs.readFileSync(new URL(file, root), 'utf8'), subtitleSandbox, { filename: file });
}
const createSubtitleRuntime = subtitleSandbox.__DT.subtitleRuntime.create;

function makeSubtitleEnv() {
  const state = { now: 1000, requests: [] };
  const runtime = createSubtitleRuntime({
    doc: {},
    source: { platform: 'youtube', take: () => null, replay() {} },
    enabled: () => true,
    target: () => 'zh-CN',
    styleId: () => 'plain',
    intensity: () => 'standard',
    now: () => state.now,
    player: () => null,
    videoId: () => 'A',
    send(msg) {
      let resolve;
      const promise = new Promise((r) => {
        resolve = r;
      });
      state.requests.push({ msg, resolve });
      return promise;
    },
    log() {},
    toast() {}
  });
  return { state, runtime };
}

async function subtitleTrack(runtime) {
  await runtime.process({
    platform: 'youtube',
    videoKey: 'A',
    trackKey: 'en',
    lang: 'en',
    kind: '',
    units: [
      { start: 0, end: 2000, text: 'Hello.' },
      { start: 2000, end: 4000, text: 'World.' }
    ]
  });
}

await t('rate_limited / budget_exhausted：成功句显示，失败句封存不进入 15s 自动重试', async () => {
  for (const reply of [
    { ok: true, results: ['你好。', null], rateLimited: true, retryAfterMs: 5000, errorCode: 'rate_limited' },
    { ok: false, error: 'budget', results: ['你好。', null], errorCode: 'budget_exhausted' }
  ]) {
    const { state, runtime } = makeSubtitleEnv();
    await subtitleTrack(runtime);
    runtime.pump(0);
    await flush();
    assert.equal(state.requests.length, 1);
    state.requests[0].resolve(reply);
    await flush(30);
    const track = runtime.inspect().track;
    assert.equal(track.trans[0], '你好。', '成功句照常显示');
    assert.equal(track.abandoned[1], true, '失败句封存');
    assert.equal(track.failedAt.length, 0, '不进入 failedAt 定时重试');
    state.now = 1000 + 15000 + 1;
    runtime.pump(0);
    await flush();
    assert.equal(state.requests.length, 1, '超过 RETRY_MS 也不自动重发：' + JSON.stringify(reply));
  }
});

await t('普通字幕失败（超时 / 网络）仍按 RETRY_MS 退避后重试', async () => {
  const { state, runtime } = makeSubtitleEnv();
  await subtitleTrack(runtime);
  runtime.pump(0);
  await flush();
  assert.equal(state.requests.length, 1);
  state.requests[0].resolve({ ok: false, error: 'network', results: [null, null] });
  await flush(30);
  const track = runtime.inspect().track;
  assert.equal(track.failedAt.length, 2);
  runtime.pump(0);
  await flush();
  assert.equal(state.requests.length, 1, 'RETRY_MS 内不重试');
  state.now = 1000 + 15000;
  runtime.pump(0);
  await flush();
  assert.equal(state.requests.length, 2, 'RETRY_MS 到点后照旧重试');
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exitCode = 1;
