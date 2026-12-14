// 本地隐私数据回归：稳定摘要成为上下文缓存身份；隐私模式缓存不落盘（与 cache.test.mjs 互补）。
// 运行：node test/privacy-local-data.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { createCache, makeKey } from '../lib/cache.js';
import { canonicalJson, sha256Hex, stableHash, stableTextHash, STABLE_HASH_VERSION } from '../lib/stable-hash.js';
import { aiContextForTexts, aiContextFingerprint, aiContextFingerprintData } from '../lib/ai-context.js';
import { contextFingerprint } from '../lib/professional/context.js';
import { createProfessionalEngine } from '../lib/professional/engine.js';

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

console.log('\n[lib/stable-hash：同步、确定性摘要]');

await t('sha256Hex 与 Node crypto 的 SHA-256 一致（ASCII / CJK / emoji / 代理项 / 块边界长度）', () => {
  const cases = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), '中文测试', '😀 emoji', 'mixed\u0000null', 'lone\ud800surrogate'];
  for (const text of cases) {
    const expected = createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');
    assert.equal(sha256Hex(text), expected, 'sha256 mismatch: ' + JSON.stringify(text).slice(0, 40));
  }
});

await t('canonicalJson：对象键序无关（与 JSON.stringify 一样忽略 undefined / 数组里的 undefined 变 null）', () => {
  assert.equal(
    canonicalJson({ b: 1, a: [1, undefined, { z: true, y: 'x' }], c: undefined }),
    '{"a":[1,null,{"y":"x","z":true}],"b":1}'
  );
});

await t('stableHash：h1 前缀、128-bit 十六进制、同输入同输出、键序无关、用途域分离', () => {
  const a = stableHash({ title: 'A', headings: ['h1'], n: 1 }, 'purpose:a');
  const b = stableHash({ n: 1, headings: ['h1'], title: 'A' }, 'purpose:a');
  assert.equal(a, b, '同一份数据的键序不应影响摘要');
  assert.match(a, new RegExp('^' + STABLE_HASH_VERSION + ':[0-9a-f]{32}$'));
  assert.notEqual(a, stableHash({ title: 'A', headings: ['h1'], n: 2 }, 'purpose:a'));
  assert.notEqual(a, stableHash({ title: 'A', headings: ['h1'], n: 1 }, 'purpose:b'));
  assert.notEqual(stableTextHash('abc', 'p'), stableTextHash('abd', 'p'));
  assert.notEqual(stableTextHash('abc', 'p'), stableTextHash('abc', 'q'));
  assert.equal(stableHash({ a: 1 }, 'p'), stableHash({ a: 1 }, 'p'));
});

await t('大量不同上下文的摘要互不相同（低碰撞）', () => {
  const seen = new Set();
  for (let i = 0; i < 3000; i += 1) {
    seen.add(stableHash({ title: 'Paper ' + i, adjacent: ['Neighbouring paragraph ' + i] }, 'rimefox:ai-context:v2'));
  }
  assert.equal(seen.size, 3000);
});

console.log('\n[AI 精翻：缓存身份随上下文变化，但键里没有上下文原文]');

const context = {
  title: 'Oncology trial',
  headings: ['Methods', 'Results'],
  abbreviations: { PFS: 'progression-free survival', OS: 'overall survival' },
  adjacent: ['The trial enrolled 39 patients.', 'Adverse events were monitored.']
};
const RAW = ['Oncology trial', 'Methods', 'Results', 'progression-free survival', 'The trial enrolled 39 patients.', 'Adverse events were monitored.'];
const TEXT = 'PFS improved.';

await t('aiContextFingerprintData / aiContextFingerprint：格式 2:h1:<32hex>，同输入同输出，无原文', () => {
  const data = aiContextForTexts(context, [TEXT]);
  const fp = aiContextFingerprintData(data);
  assert.match(fp, /^2:h1:[0-9a-f]{32}$/);
  assert.equal(fp, aiContextFingerprintData(aiContextForTexts(context, [TEXT])));
  assert.equal(aiContextFingerprint(context, [TEXT]), fp);
  for (const raw of RAW) assert.equal(fp.includes(raw), false, 'fingerprint leaked: ' + raw);
  assert.equal(aiContextFingerprintData({}), 'none');
  assert.equal(aiContextFingerprint({}, [TEXT]), 'none');
});

await t('AI 缓存键：上下文（标题 / 章节 / 相邻正文 / 缩写）变化会换键，但不含原文；普通模式旧键逐字不变', () => {
  const base = { target: 'zh-CN', style: 'plain', model: 'm', host: 'h' };
  const keyFor = ctx => makeKey({ ...base, ai: 'ai-v1:on:' + aiContextFingerprint(ctx, [TEXT]) }, TEXT);
  const on = keyFor(context);
  for (const raw of RAW) assert.equal(on.includes(raw), false, 'cache key leaked: ' + raw);
  assert.notEqual(on, keyFor({ ...context, title: 'Another paper' }));
  assert.notEqual(on, keyFor({ ...context, headings: ['Methods', 'Discussion'] }));
  assert.notEqual(on, keyFor({ ...context, adjacent: ['A different neighbouring paragraph.'] }));
  assert.notEqual(on, keyFor({ ...context, abbreviations: { PFS: 'patient functional score' } }));
  // 普通模式（AI 关闭）的旧键与新增空段都不变。
  assert.equal(makeKey(base, 'x'), 'v1|zh-CN|plain|m|h|none\nx');
  assert.equal(makeKey({ ...base, ai: '' }, 'x'), makeKey(base, 'x'));
  assert.notEqual(makeKey(base, 'x'), makeKey({ ...base, ai: 'ai-v1:on:' + aiContextFingerprintData({}) }, 'x'));
});

console.log('\n[专业 / 医学模式：上下文指纹与 profile 指纹都是摘要]');

await t('contextFingerprint：格式 2:h1:<32hex>，随字段变化，无原文', () => {
  const fp = contextFingerprint(context, [TEXT]);
  assert.match(fp, /^2:h1:[0-9a-f]{32}$/);
  assert.equal(fp, contextFingerprint(context, [TEXT]));
  for (const raw of RAW) assert.equal(fp.includes(raw), false, 'context fingerprint leaked: ' + raw);
  assert.notEqual(fp, contextFingerprint({ ...context, title: 'Another paper' }, [TEXT]));
  assert.notEqual(fp, contextFingerprint({ ...context, headings: ['Methods', 'Discussion'] }, [TEXT]));
  assert.notEqual(fp, contextFingerprint({ ...context, adjacent: ['A different neighbouring paragraph.'] }, [TEXT]));
  assert.notEqual(fp, contextFingerprint({ ...context, abbreviations: { PFS: 'patient functional score' } }, [TEXT]));
});

await t('医学模式 engine.fingerprint：上下文参与身份、随标题变化，但整串不含标题 / 章节 / 相邻正文 / 缩写定义', () => {
  const build = doc => createProfessionalEngine({ medicalMode: true }, { target: 'zh-CN', documentContext: doc });
  const a = build(context);
  const fp = a.fingerprint(TEXT);
  for (const raw of RAW) assert.equal(fp.includes(raw), false, 'professional fingerprint leaked: ' + raw);
  assert.match(fp, /h1:[0-9a-f]{32}/);
  assert.equal(fp, build(context).fingerprint(TEXT));
  assert.notEqual(fp, build({ ...context, title: 'Another paper' }).fingerprint(TEXT));
  assert.notEqual(fp, build({ ...context, headings: ['Methods', 'Discussion'] }).fingerprint(TEXT));
  assert.notEqual(fp, build({ ...context, adjacent: ['A different neighbouring paragraph.'] }).fingerprint(TEXT));
  // 发送给模型的提示词仍带有限上下文（摘要只用于缓存身份，不改提示词）。
  assert.ok(a.prompt([TEXT], []).contextInstructions.includes('Oncology trial'));
  // 普通 general 模式仍返回空串：缓存键不追加 professional 段。
  assert.equal(createProfessionalEngine({ professionalProfile: 'general' }, { target: 'zh-CN', documentContext: context }).fingerprint(TEXT), '');
});

await t('医学 + AI 同时开启的完整缓存键：仍可正常生成，且不含任何上下文原文', () => {
  const engine = createProfessionalEngine({ medicalMode: true }, { target: 'zh-CN', documentContext: context });
  const key = makeKey({
    target: 'zh-CN', style: 'plain', model: 'm', host: 'h',
    ai: 'ai-v1:on:' + aiContextFingerprint(context, [TEXT]),
    professional: engine.fingerprint(TEXT)
  }, TEXT);
  assert.ok(key.endsWith('\n' + TEXT));
  for (const raw of RAW) assert.equal(key.includes(raw), false, 'cache key leaked: ' + raw);
  const other = makeKey({
    target: 'zh-CN', style: 'plain', model: 'm', host: 'h',
    ai: 'ai-v1:on:' + aiContextFingerprint({ ...context, title: 'Another paper' }, [TEXT]),
    professional: createProfessionalEngine({ medicalMode: true }, { target: 'zh-CN', documentContext: { ...context, title: 'Another paper' } }).fingerprint(TEXT)
  }, TEXT);
  assert.notEqual(key, other);
});

console.log('\n[隐私模式缓存：noDisk 键不落盘（与 cache.test.mjs 对齐的端到端小样）]');

function fakeArea() {
  const data = {};
  const area = {
    data,
    async get(keys) {
      const out = {};
      (Array.isArray(keys) ? keys : [keys]).forEach((key) => { if (key in data) out[key] = JSON.parse(data[key]); });
      return out;
    },
    async set(obj) { Object.keys(obj).forEach((k) => { data[k] = JSON.stringify(obj[k]); }); },
    async remove(keys) { (Array.isArray(keys) ? keys : [keys]).forEach((k) => { delete data[k]; }); }
  };
  return area;
}

await t('AI + 医学身份的短文本用 { noDisk: true } 写入：session 可恢复，重启后磁盘无痕', async () => {
  const session = fakeArea();
  const local = fakeArea();
  const key = makeKey({
    target: 'zh-CN', style: 'plain', model: 'm', host: 'h',
    ai: 'ai-v1:on:' + aiContextFingerprint(context, [TEXT]),
    professional: createProfessionalEngine({ medicalMode: true }, { target: 'zh-CN', documentContext: context }).fingerprint(TEXT)
  }, TEXT);
  const a = createCache({ session, local });
  await a.ready;
  a.set(key, 'PFS 改善了。', { noDisk: true });
  await a.flush();
  assert.equal(a.get(key), 'PFS 改善了。');
  assert.equal(Object.keys(local.data).some((k) => k.indexOf('dt.cache.v1') === 0), false, '磁盘层不应有缓存键');
  const sameSession = createCache({ session, local });
  await sameSession.ready;
  assert.equal(sameSession.get(key), 'PFS 改善了。');
  const afterRestart = createCache({ session: fakeArea(), local });
  await afterRestart.ready;
  assert.equal(afterRestart.get(key), undefined);
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
