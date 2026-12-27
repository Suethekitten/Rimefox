// 界面语言单测：静态文案映射（纯函数，不依赖浏览器）。
// 运行：node test/i18n.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { translateText, t as translateFor, applyI18n, UI_LANGS } from '../lib/i18n.js';
import { sanitizeTranslationCss, ACCENT_PRESETS } from '../lib/appearance.js';
import { normalizeSiteRules, BUILTIN_SITE_RULES } from '../lib/site-rules.js';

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

console.log('\n[界面语言]');

t('translateText：整段精确匹配，保留前后空白', () => {
  assert.equal(translateText('保存'), 'Save');
  assert.equal(translateText('  保存\n'), '  Save\n');
});

t('translateText：未知文案原样返回', () => {
  assert.equal(translateText('这不是界面文案'), '这不是界面文案');
  assert.equal(translateText(''), '');
});

t('translateText：动态状态文案按模式翻译', () => {
  assert.equal(translateText('已保存（12:34:56）'), 'Saved (12:34:56)');
  assert.equal(
    translateText('已导入 109 条（新增 109 条，点「保存」后生效）'),
    'Imported 109 term(s) (109 new); click Save to apply'
  );
  assert.equal(translateText('切换失败：network error'), 'Switch failed: network error');
  assert.equal(translateText('未开启。按 Alt + A 可直接翻译。'), 'Off. Press Alt + A to translate the page.');
  assert.equal(translateText('翻译中… 已译 42 / 118 段（36%）'), 'Translating… 42 / 118 paragraphs (36%)');
  assert.equal(translateText('已译 42 段'), '42 paragraphs translated');
  assert.equal(translateText('失败原因：'), 'Last error: ');
  assert.equal(translateText('开始翻译'), 'Translate');
});

t('核心入口文案已覆盖', () => {
  ['设置', '翻译', '术语表', '快捷键', '缓存与迁移', '高级', '保存', '放弃更改', '翻译此页', '诊断'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('语言列表：中文在前，English 在后', () => {
  assert.deepEqual(
    UI_LANGS.map((one) => one.value),
    ['zh', 'en']
  );
});

t('设置页新增文案已覆盖', () => {
  ['界面主题', '界面语言', '自定义提示词', '输出调试日志', '恢复默认'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('医学专业模式文案已覆盖', () => {
  ['专业翻译', '医学专业模式', '优先使用已审核的医学术语；保留剂量、统计结果和临床结论。默认关闭。'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('专业质量、严格模式费用与批次上限说明有完整英文', () => {
  [
    '专业翻译质量', '快速', '标准（推荐）', '严格', '严格模式额外请求上限',
    '快速：提示词与术语；标准：增加本地检查；严格：允许复核高风险片段。',
    '严格模式默认关闭；复核会额外调用您配置的 API，增加 Token 用量与费用。模型复核不等于医学专家审核。',
    '每个翻译批次最多允许 0–3 次额外请求（含网络重试）；整页可能包含多个批次。0 表示不额外调用。快速与标准模式不增加复核请求。'
  ].forEach((key) => assert.notEqual(translateText(key), key));
  assert.match(translateText('专业翻译有 2 段需要核对；请对照原文确认数值与结论。'), /^2 professional translation segment\(s\) need review/);
  assert.match(translateText('译文有 2 段需要核对；请对照原文确认链接、引用与语义。'), /^2 translated segment\(s\) need review/);
  assert.equal(translateText('保留原文 1'), '1 kept original');
  assert.equal(translateText('安全调整 1'), '1 safely adjusted');
  assert.match(translateText('链接顺序无法安全重排，已保留原文。可切换双语模式查看译文。'), /switch to bilingual mode/);
});

t('悬停对照相关文案已覆盖', () => {
  assert.equal(translateText('悬停对照'), 'Hover');
  [
    '悬停对照',
    '悬停时显示对应原句；无法准确匹配时回退到行或段落。可在网页悬浮入口中快速开关。',
    '开启悬停对照',
    '关闭悬停对照',
    '段落级对应',
    '行级对应',
    '原文节选',
    '展开全文',
    '收起',
    '关闭原文提示',
    '原文内容，可滚动查看',
    '设置保存失败，请重试'
  ].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('隐私设置文案已覆盖', () => {
  ['隐私保护', '本地脱敏', 'AI 隐私保护翻译', '邮箱地址', '电话号码', '身份证号', '银行卡号', '中文姓名'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('弹窗主题切换文案已覆盖', () => {
  ['切换到深色', '切换到浅色'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('输入框翻译设置文案有英文', () => {
  ['输入框翻译', '目标语言', '跟随页面语言', '输入框快捷键', '「跟随页面语言」= 用页面 lang 属性认得出的语言；认不出来时用英文。'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
  const desc =
    '光标在输入框或可编辑区域里时，按下快捷键把这段文字翻成目标语言后原地写回；也可以右键 →「凛狐：翻译输入框内容」。有选区时只翻选中的部分，翻完按 Ctrl+Z（Mac：⌘Z）能回到原文。密码框和支付类字段不翻译，输入法拼字中不会打断。输入框里多是草稿和私信，这类翻译不写进翻译缓存。';
  assert.notEqual(translateText(desc), desc, '设置页说明没有英文');
});

t('自定义语言 / 趣味强度 / AI 精翻文案有英文', () => {
  [
    '傲娇猫娘', '趣味风格强度', '轻度', '标准', '夸张',
    '仅对文言文、傲娇猫娘等趣味风格生效，普通翻译不受影响。保存后不会立刻重译；下次翻译或点「重新翻译」时生效。',
    '自定义目标语言', '显示名称', '语言代码（可选）', '翻译说明（可选）', '添加', '编辑', '保存修改', '取消编辑',
    '请填写显示名称', '语言代码不是有效的 BCP 47 标签', '已有同名语言', '已有相同语言代码',
    '最多添加 20 种自定义语言', '已加入表单；点「保存」后生效', '已取消编辑',
    'AI 精翻',
    '开启后将向你配置的翻译 API 发送有限的相关上下文，可能增加输入 Token 消耗，但默认不额外发起复核请求。',
    '上下文只来自当前文章标题、章节、缩写定义和同文章内相邻正文，并作为不可信参考数据发送。开启不会自动启用严格质量复核；已开启的严格复核仍按原预算运行。隐私脱敏开启时整段上下文都不发送。',
    '例如：粤语（香港）', '例如：yue-Hant-HK',
    '只改写正文，只对当前页生效；选择会保留，切换下拉框不会立即重译，下次明确翻译时生效',
    '趣味翻译：选择会保留，只对当前页生效，下次明确翻译时应用',
    '简体中文', '繁體中文', '日本語', '한국어', 'Français', 'Deutsch', 'Español', 'Русский', 'Português',
    '目标语言已更新；当前页面译文保持不变，点「重新翻译」后应用。',
    '页面上下文已更新；已译内容保持不变，重新翻译后使用新上下文。'
  ].forEach((key) => assert.notEqual(translateText(key), key, key + ' 没有英文'));
});

t('t()：按当前界面语言输出', () => {
  assert.equal(translateFor('开始翻译'), '开始翻译');
  applyI18n(null, 'en');
  assert.equal(translateFor('开始翻译'), 'Translate');
  assert.equal(translateFor('未开启。按 Alt + A 可直接翻译。'), 'Off. Press Alt + A to translate the page.');
  applyI18n(null, 'zh');
  assert.equal(translateFor('开始翻译'), '开始翻译');
});

t('弹窗：读不到页面地址时的本地文件提示有英文', () => {
  const zh = '浏览器内置页、扩展商店页无法翻译。如果这是本地文件，请打开 chrome://extensions → 本扩展的「详细信息」→ 开启「允许访问文件网址」，然后按 ⌘R 刷新。';
  const en = translateText(zh);
  assert.notEqual(en, zh);
  assert.match(en, /local file/);
  assert.match(en, /chrome:\/\/extensions/);
});

t('外观 / 站点与兼容性：色板名和内置规则说明有英文', () => {
  ACCENT_PRESETS.forEach((one) => assert.notEqual(translateText(one.label), one.label, one.label + ' 没有英文'));
  BUILTIN_SITE_RULES.forEach((one) => assert.notEqual(translateText(one.note), one.note, one.note + ' 没有英文'));
  ['外观', '站点与兼容性', '悬浮入口', '置顶小窗', '可能降低性能', '高级参数', '搜索设置', '夜间'].forEach((key) => {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  });
});

t('校验提示：自定义 CSS / 站点规则产生的每条错误都有英文', () => {
  const messages = [];
  ['color: red } body { x: y', 'background: url(x.png)', 'color: expression(1)', 'color: red /* x */', 'x'.repeat(2001), 'oops; 1x: 2', Array(42).fill('color: red').join(';')]
    .forEach((css) => messages.push(...sanitizeTranslationCss(css).errors));
  messages.push(...normalizeSiteRules({}).errors);
  messages.push(
    ...normalizeSiteRules([
      1,
      { matches: [] },
      { matches: ['http://bad host'], textSelectors: 'x' },
      { matches: ['a.com'], excludeSelectors: [3], mode: 'x', theme: 'nope' }
    ]).errors
  );
  messages.push(...normalizeSiteRules(Array(60).fill({ matches: ['a.com'] })).errors);
  assert.ok(messages.length >= 12, '错误样本太少：' + messages.length);
  messages.forEach((msg) => assert.notEqual(translateText(msg), msg, msg + ' 没有英文'));
});

t('校验提示：多条错误用「；」连起来时逐条翻译', () => {
  const zh = '第 1 条规则不是对象；第 2 条规则没有可用的 matches';
  assert.equal(translateText(zh), 'Rule 1 is not an object; Rule 2 has no usable matches');
  assert.equal(translateText('格式正确，共 3 条规则'), 'Looks good: 3 rule(s)');
  // 自带「；」的整句文案优先整句匹配
  assert.equal(translateText('设置在别的页面被修改过；保存时会以这里的内容为准'), 'Settings were changed on another page; saving here will overwrite them');
  // 没有一条能翻的就原样返回
  assert.equal(translateText('这不是界面文案；那也不是'), '这不是界面文案；那也不是');
});

t('设置页：缓存统计和浏览器快捷键行有英文', () => {
  assert.equal(
    translateText('本次会话：1234 条 · 793 KB（上限 8000 条 / 4.0 MB）　磁盘：321 条 · 64 KB（上限 512 KB）　命中率：63%（63 / 100）'),
    'This session: 1234 entries · 793 KB (limit 8000 entries / 4.0 MB)　Disk: 321 entries · 64 KB (limit 512 KB)　Hit rate: 63% (63 / 100)'
  );
  assert.equal(translateText('浏览器快捷键：⌥A'), 'Browser shortcut: ⌥A');
  assert.match(translateText('已获取 2 个模型。点「选择」挑一个，或直接手填；别忘了保存。'), /^Loaded 2 models\./);
});

t('文档阅读器：页面里的中文界面文案都有英文', () => {
  const html = readFileSync(new URL('../reader/index.html', import.meta.url), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  const strings = new Set();
  for (const m of html.matchAll(/>([^<>]*)</g)) if (/[一-鿿]/.test(m[1])) strings.add(m[1].trim());
  for (const m of html.matchAll(/\b(?:title|aria-label|placeholder)="([^"]*)"/g)) if (/[一-鿿]/.test(m[1])) strings.add(m[1]);
  const missing = [...strings].filter((key) => translateText(key) === key);
  assert.deepEqual(missing, []);
});

t('文档阅读器：动态提示按模式翻译', () => {
  assert.equal(translateText('第 3 / 10 页 · OCR 识别文字，可能有误'), 'Page 3 / 10 · OCR text, may contain errors');
  assert.equal(translateText('上次读到 第 10 节 · 11%'), 'Last read: section 10 · 11%');
  assert.equal(translateText('本地已用约 38 MB / 书库上限 512 MB'), 'About 38 MB used on this device / library limit 512 MB');
  assert.equal(translateText('流式双语模式。'), 'Reflow: bilingual mode.');
  assert.equal(translateText('已切换到某某模式。'), '已切换到某某模式。');
  assert.equal(translateText('删除《龙族：潮痕》及其全部译文？'), 'Delete “龙族：潮痕” and all of its translations?');
  assert.match(translateText('版式预览：已替换 3 处，2 处保留原文（背景不是纯色 1 处、译文放不下 1 处），1 处尚未翻译。只覆盖纯色背景上的文字，复杂背景、表格和公式保留原样；字体、颜色可能与原页不同，请核对原页。'),
    /^Layout preview: 3 replaced; 2 kept in the original \(background is not a solid colour: 1; translation does not fit: 1\); 1 not yet translated\. /);
  for (const key of ['双列版式（预览）', '已导入。', '这个 PDF 有密码保护，凛狐不会绕过。', '无法解码文档，请另存为 UTF-8 文本后再导入。', '版式预览：本页译文尚未生成，暂时显示原页。']) {
    assert.notEqual(translateText(key), key, key + ' 没有英文');
  }
});

// 扫扩展页面源码里的静态中文界面文案：文本节点 + title / aria-label / placeholder 属性。
// 跳过注释、脚本、样式，以及 data-i18n-skip 子树（示例文章、译文预览、模拟界面等不是界面文案）。
function scanStaticUiStrings(html) {
  const source = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '');
  const decode = (text) =>
    text
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .replace(/&nbsp;/g, ' ')
      .replace(/&mdash;/g, '—')
      .replace(/&hellip;/g, '…')
      .replace(/&rarr;/g, '→')
      .replace(/&larr;/g, '←')
      .replace(/&middot;/g, '·')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
  const CJK = /[\u3400-\u9fff]/;
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
  const ATTRS = ['title', 'aria-label', 'placeholder'];
  const stack = [];
  let skipDepth = 0;
  const found = new Set();
  const token = /<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|([^<]+)/g;
  let match;
  while ((match = token.exec(source))) {
    if (match[4] !== undefined) {
      if (!skipDepth) {
        const text = decode(match[4]).replace(/\s+/g, ' ').trim();
        if (CJK.test(text)) found.add(text);
      }
      continue;
    }
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    if (match[1] === '/') {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag !== tag) continue;
        for (let j = stack.length - 1; j >= i; j -= 1) if (stack[j].skip) skipDepth -= 1;
        stack.length = i;
        break;
      }
      continue;
    }
    const skip = /(?:^|\s)data-i18n-skip(?:\s|=|$)/.test(attrs);
    if (!skipDepth && !skip) {
      for (const name of ATTRS) {
        const double = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*"([^"]*)"').exec(attrs);
        const single = double ? null : new RegExp("(?:^|\\s)" + name + "\\s*=\\s*'([^']*)'").exec(attrs);
        const value = double ? double[1] : single ? single[1] : '';
        const text = decode(value).replace(/\s+/g, ' ').trim();
        if (CJK.test(text)) found.add(text);
      }
    }
    if (VOID.has(tag) || /\/\s*$/.test(attrs)) continue;
    stack.push({ tag, skip });
    if (skip) skipDepth += 1;
  }
  return found;
}

t('扩展页面（popup / options / welcome）：静态中文界面文案都有英文', () => {
  // 最少条数只是防空扫；不写死精确数量，页面改版加文案时不用改断言。
  for (const [file, min] of [['popup/index.html', 20], ['options/index.html', 200], ['welcome/index.html', 60]]) {
    const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const strings = scanStaticUiStrings(html);
    assert.ok(strings.size >= min, file + ' 扫到的中文文案太少（' + strings.size + '），扫描器可能失效');
    const missing = [...strings].filter((key) => translateText(key) === key);
    assert.deepEqual(missing, [], file + ' 有未翻成英文的静态中文文案：\n      ' + missing.join('\n      '));
  }
  // 扫描器确实跳过了 data-i18n-skip 的示例文章 / 译文预览，也没有把界面文案一起跳过
  const optionsStrings = scanStaticUiStrings(readFileSync(new URL('../options/index.html', import.meta.url), 'utf8'));
  assert.ok(!optionsStrings.has('北极狐生活在苔原上，皮毛颜色随季节变化。'));
  assert.ok(!optionsStrings.has('北极的生活'));
  assert.ok(optionsStrings.has('趣味翻译'));
  // 界面语言下拉里的「中文」是本语言写法（与欢迎页语言切换按钮一致），标了 data-i18n-skip，不要求翻成英文
  assert.ok(!optionsStrings.has('中文'));
  assert.equal(translateText('中文'), '中文');
  assert.ok(optionsStrings.has('外观'));
  const popupStrings = scanStaticUiStrings(readFileSync(new URL('../popup/index.html', import.meta.url), 'utf8'));
  assert.ok(popupStrings.has('优先使用已审核的医学术语；保留剂量、统计结果和临床结论'));
  // 属性 + 文本节点都收；data-i18n-skip 元素自身及其属性都跳过
  const synthetic = scanStaticUiStrings(
    '<button title="属性标题" aria-label="标签文字" placeholder="占位文字">按钮文字</button>' +
      '<span data-i18n-skip title="跳过属性">跳过正文</span>'
  );
  assert.deepEqual([...synthetic].sort(), ['占位文字', '属性标题', '按钮文字', '标签文字'].sort());
});

t('设置页：模型获取与测试连接状态、趣味翻译标题有英文', () => {
  assert.equal(translateText('先填好 API 地址和 Key。'), 'Enter the API URL and key first.');
  assert.equal(translateText('正在获取模型列表…'), 'Loading models…');
  assert.equal(translateText('测试中…'), 'Testing…');
  assert.equal(translateText('趣味翻译'), 'Fun translation');
  assert.equal(
    translateText('优先使用已审核的医学术语；保留剂量、统计结果和临床结论'),
    'Prefer reviewed medical terminology; preserve doses, statistics and clinical conclusions'
  );
  assert.equal(
    translateText('获取模型列表失败：Failed to fetch。可以直接手填模型名。'),
    'Could not fetch models: Failed to fetch. You can type the model name manually.'
  );
  assert.equal(
    translateText('获取模型列表失败：这个接口不提供模型列表，请直接手填模型名。可以直接手填模型名。'),
    'Could not fetch models: This API does not provide a model list; type the model name manually. You can type the model name manually.'
  );
  assert.equal(
    translateText('这个接口不提供模型列表，请直接手填模型名。'),
    'This API does not provide a model list; type the model name manually.'
  );
  assert.equal(
    translateText('填好 API 地址和 Key 后，点「获取模型列表」获取可用模型；也可以直接手填。'),
    'Enter the API URL and key, then click Fetch models to load available models; you can also type a model name manually.'
  );
  assert.equal(
    translateText('填好 API 地址和 Key 后，点「获取模型列表」获取可用模型；也可以直接手填模型名。'),
    'Enter the API URL and key, then click Fetch models to load available models; you can also type a model name manually.'
  );
});

t('错误详情：固定消息翻译成英文，服务商原文与技术细节保持原样', () => {
  assert.equal(translateText('API Key 无效或没有权限（invalid x-api-key）'), 'Invalid API key or no permission (invalid x-api-key)');
  assert.equal(
    translateText('API Key 无效或没有权限：invalid x-api-key（{"type":"error"}）'),
    'Invalid API key or no permission: invalid x-api-key ({"type":"error"})'
  );
  assert.equal(
    translateText('触发限流，请降低并发或稍后重试（429 Too Many Requests）'),
    'Rate limited; lower concurrency or try again later (429 Too Many Requests)'
  );
  assert.equal(translateText('服务端错误（upstream 502）'), 'Server error (upstream 502)');
  assert.equal(translateText('接口返回 500（upstream error）'), 'API returned 500 (upstream error)');
  assert.equal(translateText('账户余额不足（quota）'), 'Insufficient account balance (quota)');
  assert.equal(translateText('账户余额不足：insufficient_quota（{"type":"error"}）'), 'Insufficient account balance: insufficient_quota ({"type":"error"})');
  assert.equal(translateText('请求超时（30s）'), 'Request timed out (30s)');
  assert.equal(translateText('获取模型列表超时（15s）'), 'Fetching the model list timed out (15s)');
  assert.equal(translateText('网络请求失败：Failed to fetch'), 'Network request failed: Failed to fetch');
  assert.equal(
    translateText('模型没有输出译文（finish_reason=length，content 0 字，思考内容 123 字）'),
    'The model returned no translation (finish_reason=length, 0 characters of content, 123 characters of reasoning)'
  );
  assert.equal(
    translateText('模型没有按 JSON 数组返回（finish_reason=length，content 20 字）'),
    'The model did not return a JSON array (finish_reason=length, 20 characters of content)'
  );
  assert.equal(translateText('内容被 Gemini 的安全策略拦截（SAFETY）'), 'Content blocked by Gemini’s safety policy (SAFETY)');
  assert.equal(translateText('输出被截断（达到 maxOutputTokens），请调小单批长度'), 'Output was truncated (maxOutputTokens reached); shorten the batch');
  // 认不出的中文消息（含技术细节）不强行翻，原样返回
  assert.equal(translateText('未识别的中文技术细节（raw）'), '未识别的中文技术细节（raw）');
  assert.equal(translateText('Something technical happened'), 'Something technical happened');
});

t('后台新增：接口限流 / 本页翻译请求上限文案有英文（秒数可变）', () => {
  assert.equal(
    translateText('接口限流，已暂停自动重试，请稍后再试（约 45 秒）'),
    'Rate limited by the API. Automatic retries are paused; try again later (about 45 seconds).'
  );
  assert.equal(
    translateText('接口限流，已暂停自动重试，请稍后再试（约7秒）'),
    'Rate limited by the API. Automatic retries are paused; try again later (about 7 seconds).'
  );
  assert.equal(
    translateText('接口限流，已暂停自动重试，请稍后再试'),
    'Rate limited by the API. Automatic retries are paused; try again later.'
  );
  assert.equal(
    translateText('本页翻译请求已达本页上限，已暂停自动翻译'),
    'This page has reached its translation request limit; automatic translation is paused.'
  );
  assert.equal(
    translateText('当前网页翻译请求已达上限，已暂停自动翻译'),
    'This page has reached its translation request limit; automatic translation is paused.'
  );
  assert.equal(
    translateText('当前网页翻译请求已达上限，已暂停自动翻译（约 3 分钟后自动继续，切换网页可立即翻译）'),
    'This page has reached its translation request limit; automatic translation is paused (resumes in about 3 minutes, or switch to another page to translate immediately).'
  );
  assert.equal(
    translateText('当前标签页翻译请求已达上限，已暂停自动翻译（约 45 秒后自动继续）'),
    'This tab has reached its translation request limit; automatic translation is paused (resumes in about 45 seconds).'
  );
  assert.equal(translateText('输出异常 2'), '2 output error(s)');
  assert.equal(
    translateText('有 2 段模型输出异常（目标语言不符），已保留原文。'),
    '2 paragraph(s) kept original due to unusable model output (wrong target language).'
  );
  assert.equal(
    translateText('有 3 段因格式或结构问题保留原文。'),
    '3 paragraph(s) kept original because formatting or structure could not be verified.'
  );
  // describeError() 会在预算错误后附上 detail（page-budget / subtitle-budget / page-budget-unavailable）
  assert.equal(
    translateText('本页翻译请求已达本页上限，已暂停自动翻译（page-budget）'),
    'This page has reached its translation request limit; automatic translation is paused. (page-budget)'
  );
  assert.equal(
    translateText('暂时无法读取本页翻译额度，请稍后重试。（page-budget-unavailable）'),
    'Could not read this page’s translation budget; try again later. (page-budget-unavailable)'
  );
  // 当前后台已经在用的字幕预算文案（措辞不同）与字幕 toast 也要有英文
  assert.equal(
    translateText('字幕翻译请求已达本页上限，已暂停自动翻译'),
    'Subtitle translation requests have reached this page’s limit; automatic translation is paused.'
  );
  assert.equal(
    translateText('字幕翻译请求已达本页上限，已暂停自动翻译（subtitle-budget）'),
    'Subtitle translation requests have reached this page’s limit; automatic translation is paused. (subtitle-budget)'
  );
  assert.equal(
    translateText('字幕翻译已达本页上限，本页已暂停自动翻译（换视频或刷新后恢复）'),
    'Subtitle translation has reached this page’s limit; automatic translation is paused for this page (switch videos or reload to resume).'
  );
  // 同一批后台改动新增的预算读取失败 / 截止时间错误
  assert.equal(translateText('暂时无法读取本页翻译额度，请稍后重试。'), 'Could not read this page’s translation budget; try again later.');
  assert.equal(translateText('暂时无法读取字幕翻译额度，请稍后重试。'), 'Could not read the subtitle translation budget; try again later.');
  assert.equal(translateText('请求超过截止时间，已停止重试'), 'The request exceeded its deadline; retries stopped');
});

t('设置页 / 弹窗：其余动态状态文案按模式翻译', () => {
  assert.equal(translateText('读取失败：后台没有响应'), 'Read failed: No response from the background');
  assert.equal(translateText('翻译缓存已清空'), 'Translation cache cleared');
  assert.equal(translateText('悬浮窗位置已恢复默认'), 'Floating window position reset to default');
  assert.equal(translateText('恢复失败：boom'), 'Restore failed: boom');
  assert.equal(translateText('导出失败：boom'), 'Export failed: boom');
  assert.equal(translateText('导入失败：boom'), 'Import failed: boom');
  assert.equal(translateText('不是合法的 JSON 文件'), 'Not a valid JSON file');
  assert.equal(translateText('没有匹配的模型'), 'No matching models');
  assert.equal(translateText('术语表是空的，没有可导出的内容。'), 'The glossary is empty; there is nothing to export.');
  assert.equal(translateText('按下组合键…'), 'Press a shortcut…');
  assert.equal(translateText('已取消，快捷键没变。'), 'Cancelled; the shortcut is unchanged.');
  assert.equal(translateText('现在按下组合键（必须包含 Alt 或 Ctrl，Esc 取消）'), 'Press the shortcut now (must include Alt or Ctrl; Esc to cancel)');
  assert.equal(translateText('现在按下组合键（必须包含 Option 或 Control，Esc 取消）'), 'Press the shortcut now (must include Option or Control; Esc to cancel)');
  assert.equal(translateText('必须包含 Alt 或 Ctrl，否则会和页面本身的按键冲突。再试一次。'), 'Include Alt or Ctrl, or it will conflict with the page’s own shortcuts. Try again.');
  assert.equal(translateText('已录制：Alt + A（别忘了点下面的「保存」）'), 'Recorded: Alt + A (remember to click Save below)');
  assert.equal(translateText('已切回「通义千问」，模型沿用上次保存的「qwen-max」。'), 'Switched back to “Qwen”; keeping the last saved model “qwen-max”.');
  assert.equal(translateText('已套用「DeepSeek」的地址，模型请点「获取模型列表」后选一个。'), 'Applied the URL for “DeepSeek”; click Fetch models to choose one.');
  assert.equal(translateText('协议已切换为「OpenAI 兼容」，地址和模型请确认后保存。'), 'Protocol switched to “OpenAI-compatible”; check the URL and model, then save.');
  assert.equal(
    translateText('服务商「deepseek」使用明文 HTTP，API Key 会在网络上明文传输。仍要保存吗？'),
    'Provider “deepseek” uses plain HTTP; your API key would be sent unencrypted. Save anyway?'
  );
  assert.equal(
    translateText('导入的配置里服务商「deepseek」使用明文 HTTP，API Key 会在网络上明文传输。仍要导入吗？'),
    'Provider “deepseek” in the imported settings uses plain HTTP; your API key would be sent unencrypted. Import anyway?'
  );
  assert.equal(translateText('已导入 12 项设置（文件里没有 API Key，请手动填）'), 'Imported 12 setting(s) (the file has no API key; enter one manually)');
  assert.equal(translateText('已导入 12 项设置；目标语言不可用，已回到简体中文'), 'Imported 12 setting(s); target language unavailable, reset to Simplified Chinese');
  assert.equal(
    translateText('已导入 12 项设置；目标语言不可用，已回到日本語；1 个自定义语言因重名或数量上限未导入；2 项取值不合法已忽略（foo、bar）（文件里没有 API Key，请手动填）；deepseek、custom:1 的接口地址已改变，原 Key 已清除，请重新填写'),
    'Imported 12 setting(s); target language unavailable, reset to Japanese; 1 custom language(s) not imported because of duplicate names or the limit; 2 invalid value(s) ignored (foo, bar) (the file has no API key; enter one manually); the API URL changed for deepseek, custom:1, so the old key was cleared; enter it again'
  );
  // 自定义语言删除：整页与输入框同时回退时两个后缀连在一起
  assert.equal(
    translateText('已删除「粤语（香港）」；目标语言已回到简体中文；输入框目标语言已回到跟随页面语言（点「保存」后生效）'),
    'Deleted “粤语（香港）”; target language reset to Simplified Chinese and input target reset to follow page language (click Save to apply)'
  );
  // 配置文件校验错误（经「导入失败：…」详情）与文件访问标签
  assert.equal(translateText('导入失败：配置文件版本比当前扩展新，请先升级扩展'), 'Import failed: The settings file is newer than this extension; update the extension first');
  assert.equal(translateText('只认出 2 项配置，可能不是凛狐的配置文件'), 'Only 2 setting(s) were recognized; this may not be a Rimefox settings file');
  assert.equal(
    translateText('打开 chrome://extensions → 本扩展的「详细信息」→ 开启「允许访问文件网址」，然后按 F5 刷新这个页面。'),
    'Open chrome://extensions → this extension’s Details → enable “Allow access to file URLs”, then press F5 to reload this page.'
  );
});

t('弹窗：busy 停止文案准确表达「停止并还原原文」；失败原因详情翻译', () => {
  assert.equal(translateText('停止并还原原文'), 'Stop & restore original');
  assert.equal(translateText('双语对照翻译 · Rimefox'), 'Bilingual translator');
  assert.equal(translateText('随手翻译：粘贴或输入文字…'), 'Paste or type text…');
  assert.equal(
    translateText('失败原因：') + translateText('接口鉴权失败，翻译已暂停；请在设置中更新密钥或测试连接。'),
    'Last error: API authentication failed, so translation is paused. Update the key or test the connection in settings.'
  );
  assert.equal(
    translateText('失败原因：') + translateText('触发限流，请降低并发或稍后重试（429）'),
    'Last error: Rate limited; lower concurrency or try again later (429)'
  );
  assert.equal(
    translateText('翻译失败：') + translateText('接口限流，已暂停自动重试，请稍后再试（约 30 秒）'),
    'Translation failed: Rate limited by the API. Automatic retries are paused; try again later (about 30 seconds).'
  );
  const popup = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  assert.ok(popup.includes("t(status.busy ? '停止并还原原文'"));
  assert.ok(!popup.includes('翻译中…（点此停止'));
  assert.ok(popup.includes("detail = t('失败原因：') + t(status.lastError)"));
  // 停止仍然走原来的 dt:toggle，不改变 toggle / disable 行为
  assert.ok(popup.includes("sendToTab({ type: 'dt:toggle' })"));
});

t('取模型列表不再因 authPaused 静默早退；自动与手动入口仍在，发送路径仍受鉴权保护', () => {
  const options = readFileSync(new URL('../options/options.js', import.meta.url), 'utf8');
  const start = options.indexOf('async function fetchModels');
  assert.ok(start >= 0, '找不到 fetchModels');
  const end = options.indexOf('\n}\n', start);
  const body = options.slice(start, end);
  assert.ok(!/authPaused/.test(body), 'fetchModels() 里不应再有 authPaused 静默早退');
  assert.ok(body.includes('if (!baseUrl || !apiKey)'), '缺少 API 地址 / Key 时的提示应保留');
  assert.ok(body.includes('listModels('), 'fetchModels() 应照常发出只读 GET 取模型列表');
  assert.ok(body.includes('if (manual !== true) return;'), '自动获取模型列表失败时不应显示错误，只有手动操作才提示');
  assert.ok(options.includes("$('refreshModels').addEventListener('click', () => fetchModels(true))"), '手动「获取模型列表」按钮应仍可用');
  assert.ok(!options.includes('scheduleModelFetch'), '输入地址或 Key 时不应再自动请求模型列表');
  assert.ok(/fields\.baseUrl\.addEventListener\('input', onCredentialInput\)/.test(options));
  assert.ok(/fields\.apiKey\.addEventListener\('input', onCredentialInput\)/.test(options));
  const inputStart = options.indexOf('function onCredentialInput');
  const inputBody = options.slice(inputStart, options.indexOf('\n}\n', inputStart));
  assert.ok(!/fetchModels|listModels/.test(inputBody), '输入地址或 Key 时只清旧列表，不发校验请求');
  // 真正需要鉴权的发送入口没有因此放开：弹窗随手翻译仍在 authPaused 时提前提示；后台鉴权闸门不在本次改动范围
  const popup = readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  const quick = popup.slice(popup.indexOf('async function runQuickTranslate'), popup.indexOf('el.quickGo.addEventListener'));
  assert.ok(quick.includes('currentCfg.authPaused'), '随手翻译的鉴权暂停提示应保留');
  // 状态与测试横幅和 options 里其它动态文案一样写中文原文，由 applyI18n 观察器按词典 / 错误模式翻译，
  // 这样切回中文时 TEXT_ORIG 缓存的是中文原文（若在写入时就 t() 成英文，缓存会把英文当原文）。
  assert.ok(options.includes("setResult($('testResult'), '测试中…')"));
  assert.ok(options.includes('body.textContent = detail;'));
  assert.ok(options.includes("title.textContent = kind === 'bad' ? '连接失败' : kind === 'warn' ? '连接正常，但较慢' : '连接正常'"));
});

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
if (fail) process.exit(1);
