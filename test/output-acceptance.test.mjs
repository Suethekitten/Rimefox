// 模型回包验收回归：语言错误 / 空正文 / 行内标记损坏 / 正确译文与缓存。
// 运行：node test/output-acceptance.test.mjs
import assert from 'node:assert/strict';
import { makeArea } from './_fake-storage.mjs';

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

const localArea = makeArea({ clone: true });
const sessionArea = makeArea({ clone: true });
let listener = null;
let calls = [];
let reply = (texts) => JSON.stringify(texts.map(() => '中文默认译文。'));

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
  tabs: { onRemoved: { addListener() {} }, sendMessage: async () => {}, query: async () => [] },
  commands: { onCommand: { addListener() {} } },
  contextMenus: { onClicked: { addListener() {} }, removeAll(cb) { if (cb) cb(); }, create() {} },
  scripting: { executeScript: async () => [], insertCSS: async () => {} }
};

globalThis.fetch = async function (url, init) {
  const body = JSON.parse(init.body);
  const texts = JSON.parse(body.messages[1].content);
  calls.push(texts.slice());
  const json = { choices: [{ message: { content: reply(texts) }, finish_reason: 'stop' }] };
  return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } });
};

await localArea.set({
  config: {
    _v: 99,
    currentProvider: '__custom__',
    providerConfig: { __custom__: { engine: 'openai', baseUrl: 'https://fake.local/v1', apiKey: 'sk-test', model: 'fake' } },
    targetLang: 'zh-CN',
    batchSize: 8,
    maxCharsPerBatch: 3000,
    privacyEnabled: false,
    skipSameLang: false
  }
});
await import('../background.js');

function send(msg) {
  return new Promise((resolve) => listener(msg, { url: 'https://example.test/article' }, resolve));
}
function translate(texts, extra) {
  return send({ type: 'translate', texts, target: 'zh-CN', style: 'plain', ...(extra || {}) });
}

const AR = 'تشمل أبرز تطبيقات الذكاء الاصطناعي محرّكات البحث المتقدمة على الويب، وروبوتات المحادثة، والمساعدات الافتراضية، والمركبات ذاتية القيادة، وتوليد المحتوى.';
const EN = 'High-profile applications of AI include advanced web search engines, chatbots, virtual assistants, autonomous vehicles and content generation.';
const ZH = '人工智能的高关注度应用包括高级网页搜索引擎、聊天机器人、虚拟助手、自动驾驶汽车和内容生成。';
const EMPTY = 'This is a substantial source paragraph that should never be accepted as an empty translation.';

await t('正确中文：非空结果，写入缓存；第二次命中缓存且不增加请求', async () => {
  reply = () => JSON.stringify([ZH]);
  calls = [];
  const first = await translate([ZH + '〔proper〕']);
  assert.equal(first.results[0], ZH);
  assert.equal(first.outputErrors[0], null);
  assert.equal(calls.length, 1);
  const second = await translate([ZH + '〔proper〕']);
  assert.equal(second.results[0], ZH);
  assert.equal(second.cached, 1);
  assert.equal(calls.length, 1, '正确结果必须可命中缓存');
});

await t('阿拉伯语原文回显：补译最多一次仍失败时不接受、不写缓存', async () => {
  reply = () => JSON.stringify([AR]);
  calls = [];
  const first = await translate([AR + '〔ar-echo〕']);
  assert.equal(first.results[0], null, '阿拉伯语原文回显不能直接当译文');
  assert.equal(first.outputErrors[0], 'wrong-language');
  assert.equal(calls.length, 2, '首次失败后只补译该单段 1 次');
  const second = await translate([AR + '〔ar-echo〕']);
  assert.equal(second.results[0], null);
  assert.equal(second.cached || 0, 0);
  assert.equal(calls.length, 4, '坏结果不能污染缓存；用户重译才会再请求');
});

await t('英文原文回显：8 段里 1 段出错只补译该单段一次即可恢复；连续失败后停止且不写缓存', async () => {
  let attempt = 0;
  reply = (texts) => {
    attempt += 1;
    if (attempt === 1) return JSON.stringify(texts.map((one, idx) => (idx === 1 ? EN : '中文译文 ' + idx + '。')));
    return JSON.stringify([ZH]);
  };
  calls = [];
  const batch = ['First normal paragraph.', EN + ' 〔en-recover〕', 'Third normal paragraph.'];
  const recovered = await translate(batch);
  assert.equal(calls.length, 2, '整批 1 次 + 仅出错单段补译 1 次');
  assert.deepEqual(calls[1], [EN + ' 〔en-recover〕'], '只补译出错的那一段');
  assert.equal(recovered.results[1], ZH);
  assert.equal(recovered.outputErrors[1], null);

  // 连续失败：补译 1 次仍返回英文原文 → 停止且不写缓存
  reply = () => JSON.stringify([EN]);
  calls = [];
  const first = await translate([EN + ' 〔en-echo〕']);
  assert.equal(first.results[0], null);
  assert.equal(first.outputErrors[0], 'wrong-language');
  assert.equal(calls.length, 2, '连续失败时最多补译 1 次即停');
  const second = await translate([EN + ' 〔en-echo〕']);
  assert.equal(second.results[0], null);
  assert.equal(second.cached || 0, 0);
  assert.equal(calls.length, 4);
});

await t('正文空回包：补译最多一次仍空时记模型失败，不是 skipped，不写缓存', async () => {
  reply = () => JSON.stringify(['']);
  calls = [];
  const first = await translate([EMPTY + ' 〔empty〕']);
  assert.equal(first.results[0], null);
  assert.equal(first.outputErrors[0], 'empty-output');
  assert.equal(calls.length, 2);
  const second = await translate([EMPTY + ' 〔empty〕']);
  assert.equal(second.results[0], null);
  assert.equal(second.cached || 0, 0);
  assert.equal(calls.length, 4);
});

await t('短英文拒绝 / 回显：即使不足 40 字母也不能缓存或注入', async () => {
  reply = () => JSON.stringify(['Sorry, I cannot help with that.']);
  calls = [];
  const src = 'This is a substantial source paragraph that the model must translate into Chinese.';
  const first = await translate([src + ' 〔short-refusal〕']);
  assert.equal(first.results[0], null);
  assert.equal(first.outputErrors[0], 'wrong-language');
  calls = [];
  const second = await translate([src + ' 〔short-refusal〕']);
  assert.equal(second.cached || 0, 0);
  assert.equal(calls.length, 2);
});

await t('截断的 JSON 数组：按解析失败处理，不当纯文本缓存', async () => {
  reply = () => '["这是一段未完成的译文';
  calls = [];
  const src = 'A substantial source paragraph for the truncated JSON regression.';
  const first = await translate([src + ' 〔truncated〕']);
  assert.equal(first.results[0], null);
  assert.equal(first.cached || 0, 0);
  const second = await translate([src + ' 〔truncated〕']);
  assert.equal(second.results[0], null);
  assert.equal(second.cached || 0, 0);
});

await t('短标签空回包：仍按无需翻译处理，不算模型失败', async () => {
  reply = () => JSON.stringify(['']);
  const res = await translate(['EN']);
  assert.equal(res.results[0], '');
  assert.equal(res.outputErrors[0], null);
});

await t('RF-07：漏掉 <f2> 且 <kN> 完整时去掉全部 <fN> 降级为普通译文（0 额外请求、不缓存）；<kN> 缺失仍拒绝', async () => {
  const source = 'Read <f1>alpha</f1> and <f2>beta</f2> now.';
  reply = () => JSON.stringify(['阅读 <f1>甲</f1> 和乙。']);
  calls = [];
  const partial = await translate([source + '〔partial〕'], { inlineProtocol: 'v1' });
  assert.equal(partial.results[0], '阅读 甲 和乙。', '应剥离 <f1> 降级为普通译文');
  assert.equal(partial.inlineErrors[0], null);
  assert.equal(partial.outputErrors[0], null);
  assert.equal(calls.length, 1, '本地降级不增加请求');
  const again = await translate([source + '〔partial〕'], { inlineProtocol: 'v1' });
  assert.equal(again.cached || 0, 0, '降级结果不进缓存');
  assert.equal(calls.length, 2);

  // <kN> 缺失：不能降级，最多补译 1 次后仍失败
  const withK = 'Read <k1><f1>link</f1></k1> and <f2>beta</f2> now.';
  reply = () => JSON.stringify(['阅读链接和 <f2>乙</f2>。']);
  calls = [];
  const brokenK = await translate([withK + '〔broken-k〕'], { inlineProtocol: 'v1' });
  assert.equal(brokenK.results[0], null, '<kN> 缺失绝不显示错误译文');
  assert.equal(brokenK.inlineErrors[0], 'missing-marker');
  assert.equal(calls.length, 2, '首次 + 最多 1 次单段补译');

  reply = () => JSON.stringify(['阅读甲和乙。']);
  calls = [];
  const allMissing = await translate([source + '〔all-missing〕'], { inlineProtocol: 'v1' });
  assert.equal(allMissing.results[0], '阅读甲和乙。');
  assert.equal(allMissing.outputErrors[0], null);
  const allMissingAgain = await translate([source + '〔all-missing〕'], { inlineProtocol: 'v1' });
  assert.equal(allMissingAgain.cached || 0, 0, 'formatMissing 只能显示，不能进缓存');
  assert.equal(calls.length, 2);

  // 多写 HTML 标签（如 <b>）：不能靠剥离 <fN> 混过，只补译出错的单段 1 次后恢复
  let leakAttempt = 0;
  reply = (texts) => {
    leakAttempt += 1;
    if (leakAttempt === 1) return JSON.stringify(texts.map((t, i) => (i === 1 ? '阅读 <b>甲</b> 和乙。' : '正常译文 ' + i + '。')));
    return JSON.stringify(['阅读 <f1>甲</f1> 和 <f2>乙</f2>。']);
  };
  calls = [];
  const leakBatch = ['Normal para A.', source + '〔markup-leak〕', 'Normal para C.'];
  const leakRes = await translate(leakBatch, { inlineProtocol: 'v1' });
  assert.equal(calls.length, 2, '多写 <b> 时只补译出错单段 1 次');
  assert.deepEqual(calls[1], [source + '〔markup-leak〕']);
  assert.equal(leakRes.results[1], '阅读 <f1>甲</f1> 和 <f2>乙</f2>。');
  assert.equal(leakRes.inlineErrors[1], null);

  // 空 <f1></f1> 剥离后无正文：不能把空串当成降级成功
  reply = () => JSON.stringify(['<f1></f1>']);
  calls = [];
  const emptyF = await translate(['<f1>Substantial paragraph text</f1> 〔empty-f〕'], { inlineProtocol: 'v1' });
  assert.equal(emptyF.results[0], null, '剥离 <fN> 后为空正文不能降级成功');
  assert.equal(calls.length, 2);

  // 整批系统性失败：连续 2 次单段补译均失败后停止该批继续补译，不把 8 段批变成 9 次请求
  reply = (texts) => JSON.stringify(texts.map(() => EN));
  calls = [];
  const allBad = Array.from({ length: 6 }, (_, i) => EN + ' 〔sys-bad-' + i + '〕');
  const sysRes = await translate(allBad);
  assert.equal(sysRes.results.every((r) => r === null), true);
  assert.equal(calls.length, 3, '1 次整批 + 最多连续 2 次单段补译即停');
});

await t('RF-08：名单 / 技术词表 / 命令 / 网址 / 标识符原样返回时不计失败', async () => {
  const verbatim = [
    'Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit, Llion Jones, Aidan N. Gomez',
    'TypeScript, JavaScript, Python, Rust, Go, Docker, Kubernetes, PostgreSQL, GraphQL',
    'npm install --save-dev @types/node typescript eslint prettier vitest',
    'https://github.com/microsoft/vscode/blob/main/src/vs/workbench/browser/parts/editor/editor.ts',
    'org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration'
  ];
  reply = (texts) => JSON.stringify(texts);
  calls = [];
  const res = await translate(verbatim);
  assert.equal(res.ok, true);
  assert.equal(res.failed, 0, '五种内容都不应计失败');
  assert.deepEqual(res.results, verbatim);
  assert.deepEqual(res.outputErrors, verbatim.map(() => null));
  assert.equal(calls.length, 1, '不应触发补译重试');
});

await t('中文译文保留英文链接标签：语言守卫忽略 k 原子，不误杀', async () => {
  const source = '<f1>Read</f1> the <k1>OpenAI</k1> documentation and <k2>DeepMind</k2> report.';
  const translated = '<f1>阅读</f1> <k1>OpenAI</k1> 文档和 <k2>DeepMind</k2> 报告。';
  reply = () => JSON.stringify([translated]);
  calls = [];
  const res = await translate([source + '〔k-atoms〕'], { inlineProtocol: 'v1' });
  assert.equal(res.results[0], translated);
  assert.equal(res.outputErrors[0], null);
  assert.equal(calls.length, 1);
});

await t('Wikipedia Fox 物种段落：中文译文在可变链接内 + 括号保留拉丁学名，不误判 wrong-language 且可命中缓存', async () => {
  const source =
    'The South American canids, including the <k1><f1>bush dog</f1></k1> (<f2>Speothos venaticus</f2>), ' +
    '<k2><f3>hoary fox</f3></k2> (<f4>Lycalopex uetulus</f4>), <k3><f5>crab-eating fox</f5></k3> (<f6>Cerdocyon thous</f6>) ' +
    'and <k4><f7>maned wolf</f7></k4> (<f8>Chrysocyon brachyurus</f8>).<k5>[7]</k5>';
  const translated =
    '南美犬科动物，包括<k1><f1>薮犬</f1></k1>（<f2>Speothos venaticus</f2>）、' +
    '<k2><f3>灰狐</f3></k2>（<f4>Lycalopex uetulus</f4>）、<k3><f5>食蟹狐</f5></k3>（<f6>Cerdocyon thous</f6>）' +
    '和<k4><f7>鬃狼</f7></k4>（<f8>Chrysocyon brachyurus</f8>）。<k5>[7]</k5>';
  reply = () => JSON.stringify([translated]);
  calls = [];
  const first = await translate([source], { inlineProtocol: 'v1' });
  assert.equal(first.results[0], translated);
  assert.equal(first.outputErrors[0], null);
  assert.equal(calls.length, 1);
  // 读缓存校验也用同一口径，不能写入后下次读缓存被误逐出
  const cached = await translate([source], { inlineProtocol: 'v1' });
  assert.equal(cached.cached, 1);
  assert.equal(cached.results[0], translated);
  assert.equal(calls.length, 1);

  // 同结构若模型直接英文回显：仍必须判 wrong-language 并拒绝
  reply = (texts) => JSON.stringify(texts);
  calls = [];
  const echoed = await translate([source.replace('[7]', '[8]')], { inlineProtocol: 'v1' });
  assert.equal(echoed.results[0], null);
  assert.equal(echoed.outputErrors[0], 'wrong-language');
});

console.log(`\n${pass} 通过 / ${fail} 失败`);
if (fail) process.exit(1);
