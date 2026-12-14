// 回归：严格质量复核（医学 strict）也要按 inlineMarkers 脱敏。
// 行内协议把邮箱 / 卡号切在 <f1>/<f2> 标记两侧时，复核请求过去漏传 inlineMarkers，导致原始敏感值
// 随复核 source / translation 再发一次。本测试驱动真实 background.js + 假 API：
// 第一次翻译请求 + 第二次严格复核请求都不含原始邮箱 / 卡号，且最终译文还原为原值。
// 运行：node test/review-privacy-inline.test.mjs
import assert from 'node:assert/strict';

import { makeArea } from './_fake-storage.mjs';

let pass = 0;
let fail = 0;
function t(name, fn) {
  try {
    fn();
    pass += 1;
    console.log('  ✓ ' + name);
  } catch (err) {
    fail += 1;
    console.log('  ✗ ' + name + '\n      ' + (err && err.message));
  }
}

const localArea = makeArea({ withDefaults: true });
const sessionArea = makeArea({ withDefaults: true });
let messageListener = null;
globalThis.chrome = {
  storage: { local: localArea, session: sessionArea, onChanged: { addListener() {} } },
  runtime: {
    onMessage: { addListener(fn) { messageListener = fn; } },
    onStartup: { addListener() {} },
    onInstalled: { addListener() {} },
    lastError: undefined,
    sendMessage: async () => ({ ok: true }),
    openOptionsPage() {}
  },
  tabs: { onRemoved: { addListener() {} }, sendMessage: async () => {}, query: async () => [] },
  commands: { onCommand: { addListener() {} } },
  contextMenus: { onClicked: { addListener() {} }, removeAll(cb) { if (cb) cb(); }, create() {} },
  scripting: { executeScript: async () => [], insertCSS: async () => {} }
};

const SECRETS = ['john.doe', '@example.com', '4242 4242'];
const DOC_SECRETS = ['AI-SECRET-TITLE', 'AI-SECRET-HEADING', 'AI-SECRET-ABBR', 'AI-SECRET-ADJACENT'];
const SOURCE = 'Mail <f1>john.doe</f1>@example.com or card <f2>4242 4242</f2> 4242 4242 about the 100 mg dose.';

// 第一次请求：把可见英文译成中文，并把剂量 100 mg 改成 200 mg（触发医学局部校验的高风险项 → strict 复核）。
// 严格复核请求（system 带【定向质量复核】）：把候选译文里的 200 mg 改回 100 mg，占位符原样保留。
const calls = [];
globalThis.fetch = async function (url, init) {
  const body = JSON.parse(init.body);
  calls.push({ url, body, raw: init.body });
  const system = String(body.messages[0].content || '');
  if (system.includes('定向质量复核')) {
    const rows = JSON.parse(body.messages[1].content);
    const fixed = rows.map((row) => String(row.translation).replace('200 mg', '100 mg'));
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(fixed) }, finish_reason: 'stop' }]
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  const texts = JSON.parse(body.messages[1].content);
  const replies = texts.map((text) => text
    .replace('Mail ', '请发邮件至 ')
    .replace(' or card ', ' 或卡号 ')
    .replace(' about the ', '，关于 ')
    .replace(' dose.', ' 剂量。')
    .replace('100 mg', '200 mg'));
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify(replies) }, finish_reason: 'stop' }]
  }), { status: 200, headers: { 'content-type': 'application/json' } });
};

await localArea.set({
  config: {
    _v: 99,
    currentProvider: 'deepseek',
    providerConfig: { deepseek: { engine: 'openai', baseUrl: 'https://fake.local/v1', apiKey: 'sk-test', model: 'fake-model' } },
    targetLang: 'zh-CN',
    batchSize: 8,
    privacyEnabled: true,
    privacyMaskEmail: true,
    privacyMaskBankCard: true,
    aiContextEnabled: true,
    professionalProfile: 'medical',
    professionalOptions: { quality: 'strict', subdomain: 'auto', maxReviewRequests: 1 },
    thinkingMode: 'off',
    customPrompt: '保留 PII 占位符，不要翻译它们。'
  }
});

await import('../background.js');

function translate(texts, extra) {
  return new Promise((resolve) => {
    messageListener(
      { type: 'translate', texts, target: 'zh-CN', style: 'plain', ...(extra || {}) },
      { url: 'https://example.com/medical-page' },
      resolve
    );
  });
}

console.log('\n[严格复核 + 行内脱敏]');

calls.length = 0;
const res = await translate([SOURCE], {
  inlineProtocol: 'v1',
  documentContext: {
    title: 'AI-SECRET-TITLE',
    headings: ['AI-SECRET-HEADING'],
    abbreviations: ['AI-SECRET-ABBR'],
    adjacent: ['AI-SECRET-ADJACENT']
  }
});

t('确实发生了两次请求：初译 + 医学 strict 复核', () => {
  assert.equal(calls.length, 2, '应有初译和严格复核两次 fetch，实际 ' + calls.length);
  assert.ok(String(calls[0].body.messages[0].content).includes('【医学专业翻译要求】'), '第一次应带医学专业提示词');
  assert.ok(String(calls[1].body.messages[0].content).includes('定向质量复核'), '第二次应是严格质量复核');
  assert.equal(res.ok, true);
  assert.equal(res.results[0], '请发邮件至 <f1>john.doe</f1>@example.com 或卡号 <f2>4242 4242</f2> 4242 4242，关于 100 mg 剂量。');
  assert.equal(res.validations[0] && res.validations[0].review && res.validations[0].review.attempted, true);
  assert.equal(res.validations[0].review.accepted, true);
});

t('两次 fetch 请求体都不含原始邮箱 / 卡号片段，且行内标记与占位符仍在', () => {
  calls.forEach((call, index) => {
    SECRETS.forEach((secret) => {
      assert.equal(call.raw.includes(secret), false, '第 ' + (index + 1) + ' 次请求泄露了 ' + secret);
    });
    const user = String(call.body.messages[1].content);
    assert.ok(user.includes('__PII_'), '第 ' + (index + 1) + ' 次请求应使用占位符');
    assert.ok(user.includes('<f1>') && user.includes('<f2>'), '第 ' + (index + 1) + ' 次请求应保留行内标记');
  });
  // 复核请求的 source / translation 两侧都必须是脱敏后的占位符文本
  const rows = JSON.parse(calls[1].body.messages[1].content);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].source.includes('__PII_'));
  assert.ok(rows[0].translation.includes('__PII_'));
});

t('AI 精翻上下文在隐私保护下完全不进任何请求，响应记录降级', () => {
  calls.forEach((call) => {
    DOC_SECRETS.forEach((secret) => {
      assert.equal(call.raw.includes(secret), false, '请求体泄露了文档上下文：' + secret);
    });
  });
  assert.equal(res.context && res.context.mode, 'ai');
  assert.equal(res.context && res.context.omitted, 'privacy');
  assert.equal(res.context && res.context.chars, 0);
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
