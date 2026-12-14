// 内容脚本空闲生命周期回归：
//   - 顶层 boot 未启用时不再挂全文档 MutationObserver / URL 轮询 / 看门狗 / 补扫监听；
//   - 启用时挂上，禁用 / 还原全部停掉，重开幂等不积累重复监听器 / 计时器；
//   - 看门狗只在 running 时存在（200s 无批次返回复位），每批返回续期，结束 / 取消清掉；
//   - 字幕 200ms tick 随字幕开关启停，配置异步晚到（onConfig / loadConfig 先后）也能启动；
//   - hover mousemove 在未启用 / hoverCompare 关闭时早退，不做 composedPath / rAF。
// 运行：node test/content-lifecycle.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('..', import.meta.url);

function flush(rounds = 20) {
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

function captureOf(options) {
  return typeof options === 'boolean' ? options : !!(options && options.capture);
}

function addListener(records, targetName, type, fn, options) {
  records.push({ target: targetName, type, fn, capture: captureOf(options) });
}

function removeListener(records, targetName, type, fn, options) {
  const capture = captureOf(options);
  const i = records.findIndex((e) => e.target === targetName && e.type === type && e.fn === fn && e.capture === capture);
  if (i >= 0) records.splice(i, 1);
}

function makeTimers() {
  const timers = {
    now: 0,
    seq: 0,
    timeouts: new Map(),
    intervals: new Map(),
    log: []
  };
  timers.setTimeout = (fn, ms) => {
    const id = ++timers.seq;
    const delay = Math.max(0, Number(ms) || 0);
    timers.timeouts.set(id, { fn, at: timers.now + delay, delay });
    timers.log.push({ kind: 'timeout', delay });
    return id;
  };
  timers.clearTimeout = (id) => {
    timers.timeouts.delete(id);
  };
  timers.setInterval = (fn, ms) => {
    const id = ++timers.seq;
    const delay = Math.max(1, Number(ms) || 1);
    timers.intervals.set(id, { fn, at: timers.now + delay, every: delay, delay });
    timers.log.push({ kind: 'interval', delay });
    return id;
  };
  timers.clearInterval = (id) => {
    timers.intervals.delete(id);
  };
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

async function boot({ iframe = false, resume = false, translateOnLoad = false, config = {}, framesReply = null } = {}) {
  const timers = makeTimers();
  const sent = [];
  const toasts = [];
  const restores = { count: 0 };
  const page = { listener: null };
  const docEvents = [];
  const winEvents = [];
  const observers = [];
  let rafCount = 0;
  const cfg = { hasKey: true, targetLang: 'zh-CN', mode: 'dual', lazy: false, skipSameLang: false, translateOnLoad, ...config };
  const documentElement = fakeElement();
  const sandbox = {
    console,
    Promise,
    URL,
    __now: () => timers.now,
    setTimeout: (fn, ms) => timers.setTimeout(fn, ms),
    clearTimeout: (id) => timers.clearTimeout(id),
    setInterval: (fn, ms) => timers.setInterval(fn, ms),
    clearInterval: (id) => timers.clearInterval(id),
    requestAnimationFrame: () => {
      rafCount += 1;
      return rafCount;
    },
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
    addEventListener(type, fn, options) {
      addListener(winEvents, 'window', type, fn, options);
    },
    removeEventListener(type, fn, options) {
      removeListener(winEvents, 'window', type, fn, options);
    },
    document: {
      documentElement,
      body: fakeElement(),
      addEventListener(type, fn, options) {
        addListener(docEvents, 'document', type, fn, options);
      },
      removeEventListener(type, fn, options) {
        removeListener(docEvents, 'document', type, fn, options);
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
          else if (msg.type === 'resume:get') reply = { ok: true, value: resume };
          else if (msg.type === 'frames:get') reply = typeof framesReply === 'function' ? framesReply(msg) : framesReply || { ok: false };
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
  sandbox.top = iframe ? {} : sandbox;
  vm.createContext(sandbox);
  vm.runInContext('Date.now = function () { return __now(); };', sandbox);
  vm.runInContext(fs.readFileSync(new URL('content/core.js', root), 'utf8'), sandbox, { filename: 'core.js' });
  vm.runInContext(fs.readFileSync(new URL('lib/inline-protocol.js', root), 'utf8'), sandbox, { filename: 'inline-protocol.js' });
  vm.runInContext(fs.readFileSync(new URL('content/units.js', root), 'utf8'), sandbox, { filename: 'units.js' });
  const DT = sandbox.__DT;
  DT.restore = () => {
    restores.count += 1;
  };
  DT.reorderedCount = () => 0;
  DT.releaseReplaced = () => 0;
  DT.refreshStale = () => 0;
  DT.collectAll = () => [];
  DT.lastCollectFull = false;
  DT.collectPage = async (accept) => ({ units: DT.collectAll(accept), full: DT.lastCollectFull });
  DT.inject = () => true;
  DT.sourceChanged = () => false;
  DT.isOwnWrite = () => false;
  DT.toast = (message) => toasts.push(message);
  vm.runInContext(fs.readFileSync(new URL('content/main.js', root), 'utf8'), sandbox, { filename: 'main.js' });
  await flush();
  return {
    sent,
    config: cfg,
    DT,
    page,
    document: sandbox.document,
    timers,
    toasts,
    restores,
    observers,
    docEvents,
    winEvents,
    rafCount: () => rafCount,
    sandbox,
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

const scanningObservers = (env) => env.observers.filter((o) => o.opts && o.opts.childList);
const activeScanning = (env) => scanningObservers(env).filter((o) => o.connected);
const activeObservers = (env) => env.observers.filter((o) => o.connected);
const docCount = (env, type) => env.docEvents.filter((e) => e.type === type).length;
const winCount = (env, type) => env.winEvents.filter((e) => e.type === type).length;

console.log('\n[顶层页面：未启用不挂常驻扫描]');

await t('boot 未启用：无全文档观察器 / 无 interval / 无补扫监听，仅保留 html 属性观察与快捷键', async () => {
  const env = await boot();
  await env.timers.advance(5000);
  assert.equal(activeScanning(env).length, 0, '不应创建全文档扫描观察器');
  assert.equal(activeObservers(env).length, 1, '只保留 keepChromeState 的小型 html 属性观察');
  assert.ok(activeObservers(env)[0].opts.attributes, '保留的是属性观察');
  assert.equal(env.timers.intervals.size, 0, '没有 URL 轮询 / 看门狗 / 其它常驻 interval');
  assert.equal(env.timers.timeouts.size, 0, 'boot 的 html 兜底定时器跑完后不应有挂起计时器');
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 0, type + ' 监听不应在未启用时挂着');
  }
  assert.equal(winCount(env, 'resize'), 0, 'resize 监听不应在未启用时挂着');
  assert.ok(docCount(env, 'keydown') >= 2, '页面内快捷键监听保留，用于首次开启');
});

await t('首次开启挂载观察器 / 1s URL 轮询 / 补扫监听；禁用后全部停掉，快捷键保留', async () => {
  const env = await boot();
  await env.timers.advance(5000);
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.DT.state.enabled, true);
  assert.equal(activeScanning(env).length, 1);
  assert.equal(env.timers.intervals.size, 1, '启用后只有 1 个 1s URL 轮询');
  assert.equal([...env.timers.intervals.values()][0].every, 1000);
  assert.equal(env.timers.timeouts.size, 0, '翻译完成后看门狗已清理，不再有永久 5s interval');
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 1, type + ' 监听应恰好 1 个');
  }
  assert.equal(winCount(env, 'resize'), 1);

  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.DT.state.enabled, false);
  assert.equal(activeScanning(env).length, 0, '禁用后全文档观察器断开');
  assert.equal(activeObservers(env).length, 1, 'html 属性观察可以保留');
  assert.equal(env.timers.intervals.size, 0, '禁用后 URL 轮询 / 看门狗 interval 清零');
  assert.equal(env.timers.timeouts.size, 0);
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 0, type + ' 监听应移除');
  }
  assert.equal(winCount(env, 'resize'), 0, 'resize 监听应移除');
  assert.ok(docCount(env, 'keydown') >= 2, '禁用后仍可用快捷键重开');
});

await t('重开幂等：重复启用 / 重译 / 关闭再开不积累监听器与计时器', async () => {
  const env = await boot();
  await env.timers.advance(5000);
  await env.message({ type: 'dt:toggle' });
  await flush();
  const firstObservers = scanningObservers(env).length;
  await env.message({ type: 'dt:retranslate' });
  await flush();
  assert.equal(activeScanning(env).length, 1, '重译不能多建观察器');
  assert.equal(env.timers.intervals.size, 1, '重译不能多建 interval');
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 1, '重译后 ' + type + ' 仍只 1 个监听');
  }
  assert.equal(winCount(env, 'resize'), 1);

  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(activeScanning(env).length, 0);
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(activeScanning(env).length, 1);
  assert.ok(scanningObservers(env).length > firstObservers, '重开时是新的观察器实例');
  assert.equal(env.timers.intervals.size, 1, '重开后仍只有 1 个 interval');
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 1, '重开后 ' + type + ' 仍只 1 个监听');
  }
  assert.equal(winCount(env, 'resize'), 1);
});

await t('子帧：路径未命中规则时只保留轻量 URL 轮询；同步启用才挂扫描；子帧关闭后观察器 / 监听 / 1s 轮询全部停掉', async () => {
  let frames = { ok: true, configured: true, state: null };
  const env = await boot({ iframe: true, framesReply: () => frames });
  await flush();
  assert.equal(activeScanning(env).length, 0, '未同步到启用状态时不应挂全文档观察器');
  assert.equal(docCount(env, 'scroll'), 0);
  assert.equal(env.timers.intervals.size, 1, 'configured 但尚未命中路径：保留轻量 URL 轮询同步 SPA 路由');
  assert.equal([...env.timers.intervals.values()][0].every, 1000);

  frames = { ok: true, configured: true, state: { enabled: true, mode: 'dual', target: 'zh-CN', langInfo: null, style: 'plain', intensity: 'standard' } };
  await env.message({ type: 'dt:framesChanged' });
  await flush();
  assert.equal(env.DT.state.enabled, true);
  assert.equal(activeScanning(env).length, 1, '子帧规则同步启用后挂扫描观察器');
  assert.equal(env.timers.intervals.size, 1);
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 1, '子帧启用后 ' + type + ' 恰好 1 个');
  }
  assert.equal(winCount(env, 'resize'), 1);
  assert.equal(env.timers.timeouts.size, 0);

  frames = { ok: true, configured: true, state: { enabled: false, mode: 'dual', target: 'zh-CN', langInfo: null, style: 'plain', intensity: 'standard' } };
  await env.message({ type: 'dt:framesChanged' });
  await flush();
  assert.equal(env.DT.state.enabled, false);
  assert.equal(activeScanning(env).length, 0, '子帧关闭后全文档观察器断开');
  assert.equal(env.timers.intervals.size, 0, '子帧关闭后 1s URL 轮询也停止（等顶层重开广播）');
  assert.equal(env.timers.timeouts.size, 0);
  for (const type of ['toggle', 'scroll', 'mouseover', 'focusin', 'click']) {
    assert.equal(docCount(env, type), 0, '子帧关闭后 ' + type + ' 监听移除');
  }
  assert.equal(winCount(env, 'resize'), 0);
});

console.log('\n[看门狗：只在 running 时存在，200s 无进展复位]');

await t('runner 在途时有 200s 看门狗；每次批次返回续期；完成后清理；取消时清理', async () => {
  const env = await boot({ config: { lazy: false, skipSameLang: false, concurrency: 1, batchSize: 1 } });
  await env.timers.advance(5000);
  const injected = [];
  const units = ['First English sentence.', 'Second English sentence.'].map((text, index) => ({
    el: { ...fakeElement(), isConnected: true, getBoundingClientRect: () => ({ width: 500, height: 20, top: 0, bottom: 20 }) },
    text,
    index,
    style: 'plain',
    sentences: []
  }));
  env.DT.collectAll = (accept) => units.filter((u) => !u.done).filter((u) => !accept || accept(u));
  env.DT.inject = (unit, text) => {
    injected.push(text);
    return true;
  };
  let resolveFirst;
  let resolveSecond;
  let calls = 0;
  env.DT.send = (msg) => {
    if (msg.type === 'config:get') return Promise.resolve({ ok: true, config: env.config });
    if (msg.type === 'resume:get') return Promise.resolve({ ok: true, value: false });
    if (msg.type === 'translate') {
      calls += 1;
      return new Promise((resolve) => {
        if (calls === 1) resolveFirst = resolve;
        else resolveSecond = resolve;
      });
    }
    return Promise.resolve({ ok: true });
  };
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(calls, 1);
  assert.equal(env.DT.control.status().busy, true);
  assert.equal(env.timers.timeouts.size, 1, 'running 时只有 1 个看门狗 timeout');
  assert.equal([...env.timers.timeouts.values()][0].delay, 200000, '判据仍是 200s 无批次返回');

  await env.timers.advance(1000);
  assert.equal(calls, 1);
  resolveFirst({ ok: true, results: ['第一句译文。'] });
  await flush();
  assert.equal(calls, 2, '首批返回后续期并继续下一批');
  assert.equal(env.timers.timeouts.size, 1, '续期后仍只有 1 个看门狗，不叠加');
  assert.equal([...env.timers.timeouts.values()][0].at, env.timers.now + 200000, '按最近一次批次返回重新计时');

  resolveSecond({ ok: true, results: ['第二句译文。'] });
  await flush();
  assert.equal(env.DT.control.status().busy, false);
  assert.equal(env.timers.timeouts.size, 0, '本轮结束后看门狗清理');
  assert.deepEqual(injected, ['第一句译文。', '第二句译文。']);

  // 再次开启并卡住：看门狗在 200s 无进展时复位；199999ms 不误杀。
  await env.message({ type: 'dt:toggle' });
  await flush();
  calls = 0;
  units.forEach((u) => {
    u.done = false;
  });
  env.DT.send = (msg) => {
    if (msg.type === 'config:get') return Promise.resolve({ ok: true, config: env.config });
    if (msg.type === 'resume:get') return Promise.resolve({ ok: true, value: false });
    if (msg.type === 'translate') {
      calls += 1;
      return new Promise(() => {});
    }
    return Promise.resolve({ ok: true });
  };
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.DT.control.status().busy, true);
  const before = env.timers.now;
  await env.timers.advance(199999);
  assert.equal(env.DT.control.status().busy, true, '199999ms 不误杀');
  assert.ok(!env.toasts.some((m) => m.includes('复位')));
  await env.timers.advance(1);
  assert.equal(env.timers.now, before + 200000);
  await flush();
  assert.equal(env.DT.control.status().busy, false, '200s 无进展后复位 running');
  assert.ok(env.toasts.some((m) => m.includes('复位并重新开始')), '给出复位提示');
  // 复位后自动再开一轮：新 watchdog 仍只有一个（旧的在途 Promise 已被 runId 作废）
  await env.timers.advance(700);
  assert.equal(calls, 2, '复位后自动重新开始翻译');
  assert.equal(env.timers.timeouts.size, 1);
  assert.equal([...env.timers.timeouts.values()][0].delay, 200000);
  // 禁用 -> cancelRun 清掉看门狗
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.timers.timeouts.size, 0, '禁用 / 取消时看门狗清理');
});

await t('禁用时在途翻译的看门狗立即清理（不用等 200s）', async () => {
  const env = await boot({ config: { lazy: false, skipSameLang: false, concurrency: 1 } });
  await env.timers.advance(5000);
  const unit = {
    el: { ...fakeElement(), isConnected: true, getBoundingClientRect: () => ({ width: 500, height: 20, top: 0, bottom: 20 }) },
    text: 'Pending sentence.',
    index: 0,
    style: 'plain',
    sentences: []
  };
  env.DT.collectAll = (accept) => [unit].filter((u) => !u.done).filter((u) => !accept || accept(u));
  env.DT.inject = () => true;
  env.DT.send = (msg) => {
    if (msg.type === 'config:get') return Promise.resolve({ ok: true, config: env.config });
    if (msg.type === 'resume:get') return Promise.resolve({ ok: true, value: false });
    if (msg.type === 'translate') return new Promise(() => {});
    return Promise.resolve({ ok: true });
  };
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.DT.control.status().busy, true);
  assert.equal(env.timers.timeouts.size, 1);
  await env.message({ type: 'dt:toggle' });
  await flush();
  assert.equal(env.timers.timeouts.size, 0, '取消轮次后计时器立刻清除');
  assert.equal(env.timers.intervals.size, 0);
  assert.equal(activeScanning(env).length, 0);
});

console.log('\n[字幕 200ms tick 随开关启停]');

// 直接用 createRuntime 验证 tick interval 的创建 / 清理（关闭时走 tick 的关闭分支撤去叠层）。
{
  const timers = makeTimers();
  const sandbox = {
    console,
    Promise,
    URL,
    URLSearchParams,
    setInterval: (fn, ms) => timers.setInterval(fn, ms),
    clearInterval: (id) => timers.clearInterval(id),
    __DT: {
      log() {},
      toast() {},
      STYLE_IDS: ['plain', 'classical', 'catgirl'],
      state: {},
      subtitleSource: { take: () => null, replay() {} }
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const file of ['content/subtitles-core.js', 'content/subtitles.js']) {
    vm.runInContext(fs.readFileSync(new URL(file, root), 'utf8'), sandbox, { filename: file });
  }
  const createRuntime = sandbox.__DT.subtitleRuntime.create;

  await t('createRuntime：关闭时不建 200ms interval，开启才建且幂等，关闭时清理并交还原生字幕', async () => {
    let on = false;
    let replays = 0;
    const layoutUpdates = [];
    const runtime = createRuntime({
      doc: {},
      source: { platform: 'youtube', take: () => null, replay: () => { replays += 1; }, player: () => null, videoKey: () => '' },
      layout: { update: (next) => layoutUpdates.push(next), apply() {} },
      enabled: () => on,
      target: () => 'zh-CN',
      styleId: () => 'plain',
      intensity: () => 'standard',
      now: () => timers.now,
      player: () => null,
      videoId: () => '',
      send: () => Promise.resolve({ ok: true }),
      log() {},
      toast() {}
    });
    runtime.start();
    assert.equal(replays, 1, '启动时仍向来源层要一次 replay');
    assert.equal(timers.intervals.size, 0, '字幕默认关闭：不应有 200ms tick');
    assert.equal([...timers.intervals.values()].some((x) => x.delay === 200), false);

    on = true;
    runtime.sync();
    runtime.sync();
    assert.equal(timers.intervals.size, 1, '开启后恰好 1 个 interval');
    assert.equal([...timers.intervals.values()][0].every, 200);
    // 手动触发一次 tick：没有播放器时安全返回
    [...timers.intervals.values()][0].fn();

    const beforeOff = layoutUpdates.length;
    on = false;
    runtime.sync();
    runtime.sync();
    assert.equal(timers.intervals.size, 0, '关闭后 tick interval 清理');
    assert.ok(layoutUpdates.length > beforeOff, '关闭时执行一次关闭分支');
    assert.equal(layoutUpdates[layoutUpdates.length - 1], null, '布局交还 / 撤去叠层');
    assert.equal(replays, 1, '关闭不该重复 replay');

    on = true;
    runtime.sync();
    assert.equal(timers.intervals.size, 1, '重开恢复 tick 且不叠加');
    runtime.stop();
    assert.equal(timers.intervals.size, 0, 'stop() 清理 interval');
  });

  await t('页面级实例：脚本启动时 config 尚未加载不会永远不启动；onConfig 到达后按开关启停', async () => {
    const hooks = [];
    const t2 = makeTimers();
    let replays = 0;
    const stub = {
      log() {},
      toast() {},
      uiText(zh) {
        return zh;
      },
      STYLE_IDS: ['plain', 'classical', 'catgirl'],
      state: { config: null },
      subtitleSource: {
        platform: 'youtube',
        take: () => null,
        replay: () => {
          replays += 1;
        },
        player: () => null,
        videoKey: () => '',
        captionsOn: () => false,
        matches: () => true
      },
      onConfig(fn) {
        hooks.push(fn);
        if (stub.state.config) fn(stub.state.config);
      }
    };
    const sb = {
      console,
      Promise,
      URL,
      URLSearchParams,
      setInterval: (fn, ms) => t2.setInterval(fn, ms),
      clearInterval: (id) => t2.clearInterval(id),
      location: { hostname: 'www.youtube.com', href: 'https://www.youtube.com/watch?v=A', origin: 'https://www.youtube.com' },
      document: { querySelectorAll: () => [], getElementById: () => null, createElement: fakeElement, head: fakeElement(), documentElement: fakeElement() },
      __DT: stub
    };
    sb.window = sb;
    vm.createContext(sb);
    for (const file of ['content/subtitles-core.js', 'content/subtitles.js']) {
      vm.runInContext(fs.readFileSync(new URL(file, root), 'utf8'), sb, { filename: file });
    }
    assert.equal(replays, 1);
    assert.equal(t2.intervals.size, 0, 'config 未加载（相当于默认关闭）时无 tick');
    assert.ok(hooks.length >= 1, '字幕运行时订阅了配置变化');
    stub.state.config = { hasKey: true, subtitleTranslate: false };
    stub.emitConfig = (cfg) => hooks.forEach((fn) => fn(cfg));
    stub.emitConfig(stub.state.config);
    assert.equal(t2.intervals.size, 0, '字幕开关关闭仍然无 tick');

    stub.state.config = { hasKey: true, subtitleTranslate: true };
    stub.emitConfig(stub.state.config);
    assert.equal(t2.intervals.size, 1, 'loadConfig 晚到 emitConfig 后必须启动 tick');
    assert.equal([...t2.intervals.values()][0].delay, 200);
    stub.emitConfig(stub.state.config);
    assert.equal(t2.intervals.size, 1, '重复广播不叠 interval');

    stub.state.config = { hasKey: true, subtitleTranslate: false };
    stub.emitConfig(stub.state.config);
    assert.equal(t2.intervals.size, 0, '关闭广播停掉 tick');
    assert.equal(t2.intervals.size, 0);
  });
}

console.log('\n[hover mousemove 早退]');

await t('mousemove：页面翻译未开启 / hoverCompare 关闭时不 composedPath、不排 rAF', async () => {
  const events = {};
  const configHooks = [];
  const state = { enabled: false, config: { hoverCompare: true } };
  let raf = 0;
  let cancelled = 0;
  const sandbox = {
    console,
    Promise,
    URL,
    __DT: {
      state,
      log() {},
      toast() {},
      uiText: (zh) => zh,
      onConfig(fn) {
        configHooks.push(fn);
        if (state.config) fn(state.config);
      }
    },
    document: {
      addEventListener(type, fn) {
        events[type] = fn;
      }
    },
    addEventListener() {},
    requestAnimationFrame() {
      raf += 1;
      return raf;
    },
    cancelAnimationFrame() {
      cancelled += 1;
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(new URL('content/units.js', root), 'utf8'), sandbox, { filename: 'units.js' });
  vm.runInContext(fs.readFileSync(new URL('content/hover.js', root), 'utf8'), sandbox, { filename: 'hover.js' });
  assert.equal(typeof events.mousemove, 'function', 'hover 仍保留 mousemove 监听');
  let composed = 0;
  const event = {
    target: {},
    clientX: 5,
    clientY: 6,
    composedPath() {
      composed += 1;
      return [{ nodeType: 3 }];
    }
  };
  events.mousemove(event);
  assert.equal(composed, 0, '未开启时不做 composedPath');
  assert.equal(raf, 0, '未开启时不排 rAF');

  state.enabled = true;
  state.config.hoverCompare = false;
  events.mousemove(event);
  assert.equal(composed, 0, 'hoverCompare 关闭时不做 composedPath');
  assert.equal(raf, 0, 'hoverCompare 关闭时不排 rAF');

  state.config.hoverCompare = true;
  events.mousemove(event);
  assert.ok(composed > 0, '开启时正常取 composedPath');
  assert.equal(raf, 1, '开启时正常排 rAF');
  const afterOn = composed;

  // 配置变化（关闭 hoverCompare）要撤掉尚未执行的 rAF，避免下一帧再跑命中测试
  configHooks.forEach((fn) => fn(state.config));
  assert.equal(cancelled, 1);
  state.config.hoverCompare = false;
  events.mousemove(event);
  assert.equal(composed, afterOn);
  assert.equal(raf, 1);
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exitCode = 1;
