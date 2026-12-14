// 诊断脱敏回归：DT.diagnose 默认去 URL query/hash 与文字预览；options/diagnose.js 复制前再过滤一层。
// 运行：node test/diagnostics-privacy.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

import { redactUrl, redactDiagnostic } from '../lib/diagnostics.js';

let pass = 0;
let fail = 0;
async function t(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    fail += 1;
    console.log('  ✗ ' + name + '\n      ' + (err && err.message));
  }
}

// ---------- 假 DOM：只够喂 content/core.js + units.js + dom.js 的 DT.diagnose ----------
function textNode(value) {
  return { nodeType: 3, nodeValue: value };
}
function fakeEl(tag, kids) {
  const el = {
    nodeType: 1, tagName: tag, className: '', id: '', hidden: false, isContentEditable: false,
    attrs: {}, childNodes: kids, children: kids.filter((k) => k.nodeType === 1),
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name); },
    getAttribute(name) { return this.hasAttribute(name) ? this.attrs[name] : null; },
    closest() { return null; },
    matches() { return false; },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  el.textContent = kids.map((k) => (k.nodeType === 3 ? k.nodeValue : k.textContent)).join('');
  return el;
}

// 载入真实的内容脚本（vm 里跑），返回 { sandbox, DT, document }。
function loadContent(href) {
  const loc = new URL(href);
  const sandbox = {
    console, URL, Set, Map, WeakMap, WeakSet, JSON, Math, Date, String, Number, Array, Object,
    RegExp, Error, Promise, setTimeout, clearTimeout, Uint8Array, Uint32Array
  };
  sandbox.window = sandbox;
  sandbox.document = {
    addEventListener() {}, documentElement: fakeEl('HTML', []), body: null,
    querySelectorAll() { return []; }, createElement() { return fakeEl('DIV', []); },
    createTreeWalker() { return { nextNode() { return null; } }; }, getElementsByTagName() { return []; },
    readyState: 'complete', hidden: false, title: ''
  };
  sandbox.addEventListener = function () {};
  sandbox.location = { href, origin: loc.origin, pathname: loc.pathname, protocol: loc.protocol, host: loc.host };
  sandbox.navigator = { userAgent: 'test', language: 'en' };
  sandbox.innerWidth = 1000;
  sandbox.innerHeight = 800;
  sandbox.getComputedStyle = () => ({ display: 'block', whiteSpace: 'normal', position: 'static' });
  sandbox.requestAnimationFrame = () => 0;
  sandbox.MutationObserver = class { observe() {} disconnect() {} };
  vm.createContext(sandbox);
  for (const file of ['content/core.js', 'content/units.js', 'content/dom.js']) {
    vm.runInContext(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'), sandbox, { filename: file });
  }
  return { sandbox, DT: sandbox.__DT, document: sandbox.document };
}

console.log('\n[redactUrl：只留 origin + pathname]');

await t('http(s)：去掉 query / hash，保留 origin + pathname', () => {
  assert.equal(redactUrl('https://example.com/article/42?token=SECRET#private'), 'https://example.com/article/42');
  assert.equal(redactUrl('https://sub.example.com:8443/a/b?x=1#y'), 'https://sub.example.com:8443/a/b');
  assert.equal(redactUrl('http://example.com/'), 'http://example.com/');
  assert.equal(redactUrl('https://example.com/path?q=%E4%B8%AD%E6%96%87#top'), 'https://example.com/path');
});

await t('file: 保留 file://+pathname；about:/data:/blob: 不保留可能含内容的路径', () => {
  assert.equal(redactUrl('file:///C:/Users/me/secret%20page.html?x=1#h'), 'file:///C:/Users/me/secret%20page.html');
  assert.equal(redactUrl('about:blank?x=1#y'), 'about:blank');
  assert.equal(redactUrl('data:text/plain,private-page-text'), 'data:');
  assert.equal(redactUrl('blob:https://example.com/6f1a-private-id'), 'blob:');
});

await t('解析不了的地址退回到第一个 ? / # 之前；null/空串安全', () => {
  assert.equal(redactUrl('not a url?secret=1#frag'), 'not a url');
  assert.equal(redactUrl(''), '');
  assert.equal(redactUrl(null), '');
  assert.equal(redactUrl(undefined), '');
});

console.log('\n[redactDiagnostic：不依赖内容脚本，设置页兜底]');

const legacyReport = {
  version: '0.19.1', url: 'https://example.com/article/42?token=SECRET#private',
  target: 'zh-CN', mode: 'dual', redacted: false,
  units: [{
    tag: 'P', cls: 'para', display: 'block', position: 'static', area: 'content', descend: false,
    directText: 'direct secret text', text: 'Hello private page text', length: 24, lines: 1,
    paragraph: { index: 0, total: 1, anchor: 'inside', fallback: '' }, skipByLength: false, alreadyTarget: false
  }],
  skipped: [{ tag: 'SCRIPT', cls: '', reason: 'tag-skip:SCRIPT', text: 'var secret = 1;', directText: '' }],
  summary: { units: 1, skipped: 1, wouldSkipByText: 0, wouldSkipByLang: 0 },
  placements: [{ tag: 'P', cls: 'para', where: 'inside', area: 'content', span: false, mode: 'dual', text: '译文预览', cite: 'exact' }],
  failures: { translated: 1, failed: 0, recentFailures: [{ kind: 'render', code: 'invalid-inline', reason: 'x', sourceLength: 12, sourceMarkers: 2 }] }
};

await t('去掉 URL query/hash 与任意层级的文字预览字段，保留结构与计数', () => {
  const safe = redactDiagnostic(legacyReport);
  const json = JSON.stringify(safe);
  assert.equal(safe.url, 'https://example.com/article/42');
  assert.equal(safe.redacted, true);
  for (const raw of ['Hello private page text', 'direct secret text', 'var secret = 1;', '译文预览', 'SECRET', 'token=']) {
    assert.equal(json.includes(raw), false, '脱敏后不应包含：' + raw);
  }
  const unit = safe.units[0];
  assert.equal('text' in unit, false);
  assert.equal('directText' in unit, false);
  assert.deepEqual(
    { tag: unit.tag, cls: unit.cls, display: unit.display, position: unit.position, area: unit.area, length: unit.length, lines: unit.lines, skipByLength: unit.skipByLength, alreadyTarget: unit.alreadyTarget },
    { tag: 'P', cls: 'para', display: 'block', position: 'static', area: 'content', length: 24, lines: 1, skipByLength: false, alreadyTarget: false }
  );
  assert.deepEqual(unit.paragraph, { index: 0, total: 1, anchor: 'inside', fallback: '' });
  assert.equal(safe.skipped[0].reason, 'tag-skip:SCRIPT');
  assert.equal('text' in safe.skipped[0], false);
  assert.equal(safe.placements[0].cite, 'exact');
  assert.equal(safe.placements[0].where, 'inside');
  assert.equal('text' in safe.placements[0], false);
  assert.deepEqual(safe.summary, legacyReport.summary);
  assert.equal(safe.failures.translated, 1);
  assert.equal(safe.failures.recentFailures[0].sourceLength, 12);
});

await t('纯函数：不改原报告；重复脱敏结果不变；null/原始值安全', () => {
  const before = JSON.stringify(legacyReport);
  const once = redactDiagnostic(legacyReport);
  const twice = redactDiagnostic(once);
  assert.equal(JSON.stringify(legacyReport), before, '原报告被改动');
  assert.deepEqual(twice, once, '重复脱敏应幂等');
  assert.equal(redactDiagnostic(null), null);
  assert.equal(redactDiagnostic(undefined), undefined);
  assert.equal(redactDiagnostic('x'), 'x');
});

console.log('\n[DT.diagnose：默认脱敏；{ raw: true } 才回到旧字段]');

const HREF = 'https://example.com/article/42?token=SECRET#private';

function diagnoseWith(children, href = HREF, opts) {
  const loaded = loadContent(href);
  loaded.document.body = fakeEl('BODY', children);
  // placements 平时由注入路径写入；这里造一条旧版带 text 的，确认诊断输出不再带它。
  loaded.DT.placements = [{ tag: 'P', cls: '', where: 'inside', area: 'content', span: false, mode: 'dual', text: 'LEGACY_PLACEMENT_PREVIEW', cite: 'exact' }];
  return opts === undefined ? loaded.DT.diagnose(10) : loaded.DT.diagnose(10, opts);
}

const PAGE_CHILDREN = [
  fakeEl('SCRIPT', [textNode('var secret = "only-in-script";')]),
  fakeEl('P', [textNode('Hello world from the private page.')])
];

await t('默认输出：url 无 query/hash，units/skipped/placements 都不含文字预览，redacted=true', () => {
  const report = diagnoseWith(PAGE_CHILDREN);
  const json = JSON.stringify(report);
  assert.equal(report.redacted, true);
  assert.equal(report.url, 'https://example.com/article/42');
  for (const raw of ['Hello world from the private page.', 'only-in-script', 'LEGACY_PLACEMENT_PREVIEW', 'SECRET', 'token=', '#private']) {
    assert.equal(json.includes(raw), false, '默认诊断不应包含：' + raw);
  }
  assert.equal(report.units.length, 1);
  const u = report.units[0];
  assert.equal(u.tag, 'P');
  assert.equal(u.length, 34);
  assert.equal(u.lines, 1);
  assert.equal('text' in u, false);
  assert.equal('directText' in u, false);
  assert.equal(report.skipped.length, 1);
  assert.equal(report.skipped[0].reason, 'tag-skip:SCRIPT');
  assert.equal('text' in report.skipped[0], false);
  assert.equal('directText' in report.skipped[0], false);
  assert.equal(report.placements[0].cite, 'exact');
  assert.equal('text' in report.placements[0], false);
  // vm 里造出来的对象原型与主域不同，经 JSON 归一化后再比。
  assert.deepEqual(JSON.parse(JSON.stringify(report.summary)), { units: 1, skipped: 1, wouldSkipByText: 0, wouldSkipByLang: 0 });
});

await t('{ raw: true } 显式本地调试：保留旧 text / directText 与完整 URL', () => {
  const report = diagnoseWith(PAGE_CHILDREN, HREF, { raw: true });
  assert.equal(report.redacted, false);
  assert.equal(report.url, HREF);
  assert.equal(report.units[0].text, 'Hello world from the private page.');
  assert.ok(report.units[0].directText.includes('Hello world'));
  assert.equal(report.skipped[0].text, 'var secret = "only-in-script";');
});

await t('差分：content/dom.js 与 lib/diagnostics.js 的 URL 脱敏对同一组输入一致', () => {
  const urls = [
    'https://example.com/article/42?token=SECRET#private',
    'https://sub.example.com:8443/a/b?x=1#y',
    'http://example.com/',
    'file:///C:/Users/me/secret%20page.html?x=1#h',
    'about:blank?x=1#y',
    'data:text/plain,private-page-text',
    'blob:https://example.com/6f1a-private-id'
  ];
  for (const href of urls) {
    const loaded = loadContent(href);
    const report = loaded.DT.diagnose(10);
    assert.equal(report.url, redactUrl(href), href);
  }
});

await t('差分：设置页 redactDiagnostic 收到的旧版完整报告与默认 DT.diagnose 输出的脱敏字段一致', () => {
  const report = diagnoseWith(PAGE_CHILDREN);
  const again = redactDiagnostic(report);
  assert.equal(JSON.stringify(again), JSON.stringify(report), '默认输出已经是脱敏格式，再脱敏不应改变内容');
});

console.log('\n[options/diagnose.js：复制到剪贴板前强制脱敏]');

await t('即使内容脚本返回旧版完整报告，复制内容也不含 query/hash 与文字预览', async () => {
  const copied = [];
  const clicks = [];
  const sent = [];
  const result = { classList: { add() {}, remove() {} }, textContent: '' };
  const select = { value: '7', textContent: '', options: [], appendChild() {}, addEventListener() {} };
  const button = { disabled: false, addEventListener(type, fn) { if (type === 'click') clicks.push(fn); } };
  const previous = {
    document: globalThis.document, window: globalThis.window, chrome: globalThis.chrome,
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  };
  globalThis.document = {
    getElementById(id) {
      if (id === 'diagTab') return select;
      if (id === 'diagRun') return button;
      if (id === 'diagResult') return result;
      return null;
    },
    createElement() { return { value: '', textContent: '' }; }
  };
  globalThis.window = { addEventListener() {} };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { clipboard: { async writeText(text) { copied.push(text); } } }
  });
  globalThis.chrome = {
    tabs: {
      query: async () => [{ id: 7, url: 'https://example.com/article/42?token=SECRET#private', title: 'Secret title', lastAccessed: 1 }],
      sendMessage(tabId, msg, opts, cb) { sent.push(msg); cb(JSON.parse(JSON.stringify(legacyReport))); }
    },
    runtime: { lastError: undefined, sendMessage: async () => ({ ok: true }) }
  };
  try {
    const mod = await import('../options/diagnose.js');
    const api = mod.createPageDiagnostics();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(clicks.length, 1, '诊断按钮应已绑定');
    await clicks[0]();
    assert.equal(copied.length, 1, '应复制一次诊断 JSON');
    assert.deepEqual(sent, [{ type: 'dt:diagnose' }], '设置页只请求默认脱敏报告，不请求 raw');
    const safe = JSON.parse(copied[0]);
    assert.equal(safe.url, 'https://example.com/article/42');
    assert.equal(safe.redacted, true);
    for (const raw of ['Hello private page text', 'direct secret text', 'var secret = 1;', '译文预览', 'SECRET', 'token=', 'token']) {
      assert.equal(copied[0].includes(raw), false, '复制内容不应包含：' + raw);
    }
    assert.equal(safe.units[0].tag, 'P');
    assert.equal(safe.units[0].length, 24);
    assert.equal('text' in safe.units[0], false);
    assert.equal(safe.summary.units, 1);
    assert.ok(api && typeof api.refresh === 'function');
  } finally {
    if (previous.document === undefined) delete globalThis.document; else globalThis.document = previous.document;
    if (previous.window === undefined) delete globalThis.window; else globalThis.window = previous.window;
    if (previous.chrome === undefined) delete globalThis.chrome; else globalThis.chrome = previous.chrome;
    if (previous.navigator) Object.defineProperty(globalThis, 'navigator', previous.navigator);
  }
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
