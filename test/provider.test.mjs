// 请求门面单测：思考模式把 content 吃空时的处理（用假 fetch，不发真实请求）。
// 运行：node test/provider.test.mjs
import assert from 'node:assert/strict';

import { chat, isLengthStop, CHAT_DEADLINE_MS } from '../lib/provider.js';
import { RETRY_POLICY, parseRetryAfter, computeBackoff, retryDelayMs } from '../lib/retry.js';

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

// 假接口：按顺序吐出给定的回包，记下每次请求体
function mockFetch(replies) {
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    const reply = replies[Math.min(bodies.length - 1, replies.length - 1)];
    return new Response(JSON.stringify(reply), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return bodies;
}

function reply(content, finishReason, reasoning) {
  return { choices: [{ finish_reason: finishReason, message: { content, reasoning_content: reasoning || '' } }] };
}

const base = {
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: 'sk-test',
  model: 'deepseek-flash',
  messages: [{ role: 'user', content: '["Hello"]' }]
};

console.log('\n[思考模式与空 content]');

await t('finish_reason 的几种截断叫法都认', () => {
  assert.ok(isLengthStop('length') && isLengthStop('max_tokens') && isLengthStop('MAX_TOKENS'));
  assert.ok(!isLengthStop('stop') && !isLengthStop(''));
});

await t('content 为空 + finish_reason=length：关掉思考重试一次，拿到译文', async () => {
  const bodies = mockFetch([reply('', 'length', '想了很久……'), reply('["你好"]', 'stop')]);
  const meta = {};
  const out = await chat({ ...base, thinkingMode: 'auto', meta });
  assert.equal(out, '["你好"]');
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0].thinking, undefined, '第一次按用户设置（自动）不发思考参数');
  assert.deepEqual(bodies[1].thinking, { type: 'disabled' }, '重试时要用 DeepSeek 的关闭参数');
  assert.equal(meta.finishReason, 'stop');
  assert.equal(meta.contentLength, '["你好"]'.length);
});

await t('content 为空 + finish_reason=stop：不重试，报错带 finish_reason / 长度和思考过程', async () => {
  const bodies = mockFetch([reply('', 'stop', '答案是 ["你好"]')]);
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'auto' });
  } catch (e) {
    err = e;
  }
  assert.ok(err, '应当抛错');
  assert.equal(bodies.length, 1);
  assert.equal(err.code, 'empty_content');
  assert.match(err.message, /finish_reason=stop/);
  assert.match(err.message, /content 0 字/);
  assert.equal(err.reasoningText, '答案是 ["你好"]');
  assert.ok(!/choices/.test(err.message + err.detail), '错误信息里不该再是一段原始 JSON');
});

await t('已经关了思考还被截断：不再重试，直接报 finish_reason=length', async () => {
  const bodies = mockFetch([reply('', 'length', '')]);
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'off' });
  } catch (e) {
    err = e;
  }
  assert.equal(bodies.length, 1);
  assert.deepEqual(bodies[0].thinking, { type: 'disabled' });
  assert.match(err && err.message, /finish_reason=length/);
});

await t('正常返回：不受影响，只请求一次', async () => {
  const bodies = mockFetch([reply('["你好"]', 'stop')]);
  assert.equal(await chat({ ...base, thinkingMode: 'off' }), '["你好"]');
  assert.equal(bodies.length, 1);
});

console.log('\n[服务端不认思考参数]');

await t('400 拒绝 reasoning_effort：去掉重试；之后同一地址 + 模型直接不发，不再每批多吃一个 400', async () => {
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    if (body.reasoning_effort) {
      return new Response('{"error":{"message":"Unrecognized request argument supplied: reasoning_effort"}}', { status: 400 });
    }
    return new Response(JSON.stringify(reply('["你好"]', 'stop')), { status: 200 });
  };
  const opts = { ...base, baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', thinkingMode: 'off' };
  assert.equal(await chat(opts), '["你好"]');
  assert.equal(bodies.length, 2, '第一次：被拒绝后去掉参数重发');
  assert.equal(await chat(opts), '["你好"]');
  assert.equal(bodies.length, 3, '第二次应该只请求一次');
  assert.equal(bodies[2].reasoning_effort, undefined);
  await chat({ ...opts, model: 'o4-mini' });
  assert.equal(bodies[3].reasoning_effort, 'none', '换了模型要重新试');
});

console.log('\n[Retry-After / 退避 / 截止预算]');

await t('Retry-After 支持秒数（含小数）与 HTTP-date，无效返回 null', () => {
  assert.equal(parseRetryAfter('2'), 2000);
  assert.equal(parseRetryAfter('1.5'), 1500);
  assert.equal(parseRetryAfter('0'), 0);
  const now = Date.parse('Wed, 21 Oct 2015 07:28:00 GMT');
  assert.equal(parseRetryAfter('Wed, 21 Oct 2015 07:28:07 GMT', now), 7000);
  assert.equal(parseRetryAfter('Wed, 21 Oct 2015 07:27:00 GMT', now), 0, '过去的日期按 0 处理');
  assert.equal(parseRetryAfter('soon'), null);
  assert.equal(parseRetryAfter(''), null);
  assert.equal(parseRetryAfter(null), null);
});

await t('指数退避 + 抖动：有可断言的上下界，Retry-After 优先且封顶', () => {
  const policy = { baseMs: 100, maxMs: 1000, jitterRatio: 0.5, retryAfterCapMs: 30000 };
  assert.equal(computeBackoff(1, policy, () => 0), 50, 'attempt 1 下界 = base/2');
  assert.equal(computeBackoff(1, policy, () => 1), 100, 'attempt 1 上界 = base');
  assert.equal(computeBackoff(2, policy, () => 1), 200, '指数增长');
  assert.equal(computeBackoff(3, policy, () => 0), 200);
  assert.equal(computeBackoff(5, policy, () => 1), 1000, '封顶 maxMs');
  assert.ok(computeBackoff(4, policy, () => 0) > computeBackoff(3, policy, () => 0), '指数增长而不是线性');
  assert.equal(retryDelayMs({ attempt: 1, retryAfterMs: 5000, policy, random: () => 0 }), 5000, '尊重服务端 Retry-After');
  assert.equal(retryDelayMs({ attempt: 1, retryAfterMs: 3600000, policy, random: () => 0 }), 30000, 'Retry-After 等待有上限');
  assert.equal(retryDelayMs({ attempt: 2, retryAfterMs: null, policy, random: () => 1 }), 200, '没有 Retry-After 用指数退避');
  assert.equal(RETRY_POLICY.attempts, 3);
});

await t('429 抛出 ApiError 时带解析后的 retryAfterMs，并按上限封顶', async () => {
  globalThis.fetch = async () => new Response('{"error":{"message":"rate limit"}}', {
    status: 429,
    headers: { 'content-type': 'application/json', 'retry-after': '7' }
  });
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'off' });
  } catch (e) {
    err = e;
  }
  assert.ok(err);
  assert.equal(err.status, 429);
  assert.equal(err.retryAfterMs, 7000);
  assert.equal(err.retryable, true, '429 可重试，但不是鉴权失败');

  globalThis.fetch = async () => new Response('rate limited', {
    status: 429,
    headers: { 'retry-after': '3600' }
  });
  let capped = null;
  try {
    await chat({ ...base, thinkingMode: 'off' });
  } catch (e) {
    capped = e;
  }
  assert.equal(capped.retryAfterMs, RETRY_POLICY.retryAfterCapMs, '超长 Retry-After 封顶');

  let headerDate = null;
  globalThis.fetch = async () => new Response('rate limited', {
    status: 429,
    headers: { 'retry-after': new Date(Date.now() + 5000).toUTCString() }
  });
  try {
    await chat({ ...base, thinkingMode: 'off' });
  } catch (e) {
    headerDate = e;
  }
  assert.ok(headerDate.retryAfterMs >= 3000 && headerDate.retryAfterMs <= 6000, 'HTTP-date 转成等待毫秒：' + headerDate.retryAfterMs);
});

await t('默认 deadline 小于主翻译客户端 190s；deadline 已过不发任何请求且不可重试', async () => {
  assert.ok(CHAT_DEADLINE_MS > 0 && CHAT_DEADLINE_MS < 190000);
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response('{}', { status: 200 });
  };
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'off', deadline: Date.now() - 1 });
  } catch (e) {
    err = e;
  }
  assert.equal(calls, 0, '到点后不应该再发 HTTP');
  assert.ok(err);
  assert.equal(err.code, 'deadline_exceeded');
  assert.equal(err.retryable, false);
});

await t('fetch 悬挂到 deadline：AbortController 到点中止，返回不可重试的 deadline 错误', async () => {
  let calls = 0;
  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    calls += 1;
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  const started = Date.now();
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'off', deadline: Date.now() + 80, timeoutMs: 60000 });
  } catch (e) {
    err = e;
  }
  const elapsed = Date.now() - started;
  assert.equal(calls, 1);
  assert.ok(err);
  assert.equal(err.code, 'deadline_exceeded');
  assert.equal(err.retryable, false);
  assert.ok(elapsed < 1500, '不能等到 timeoutMs 60s：实际 ' + elapsed + 'ms');
});

await t('思考回退前检查截止时间：第一次响应已到点，不再发第二次 HTTP', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 80)); // 模拟忽略 abort、超过 deadline 才回来
    return new Response(JSON.stringify(reply('', 'length', '想了很久')), { status: 200 });
  };
  let err = null;
  try {
    await chat({ ...base, thinkingMode: 'auto', deadline: Date.now() + 30 });
  } catch (e) {
    err = e;
  }
  assert.equal(calls, 1, '到点后不再关思考重发');
  assert.ok(err);
  assert.equal(err.code, 'deadline_exceeded');
  assert.equal(err.retryable, false);
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
