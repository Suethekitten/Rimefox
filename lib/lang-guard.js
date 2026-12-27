// 译文目标语言的保守校验（纯函数，可脱离浏览器测试：test/lang-guard.test.mjs）
// 只抓一种高置信度错误：目标语言是拉丁字母语系（English / Français / Deutsch / Español / Português），
// 整段译文却几乎全是中日韩文字、还带着句末句读。
//
// 为什么只做这一种：
// - 日文和中文共用大量汉字，单看“有没有汉字”必然误判，必须结合拉丁字母比例与长度；
// - 短文本（按钮、标题、人名）、术语 / 人名清单、代码、URL 不适合做语言判定；
// - 英文译文里合理保留中文人名、日文专名、引用是允许的，所以要求中日韩文字占比很高；
// - 判断依据不足时一律放行，宁可漏过一条，也不拦正常译文。
// 两个方向共用同一套保守阈值：
// - 拉丁目标却整段中日韩：中日韩占比 >= 0.6、拉丁占比 <= 0.1；
// - 中日韩目标却整段拉丁：拉丁占比 >= 0.8、长度 >= 40、有句末标点。
// 短按钮 / 标题 / 人名、品牌 / 缩写 / 代码 / 合法中英混排都不判；宁可漏过，不误杀。
const LETTER = /\p{L}/gu;
const CJK = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af\u1100-\u11ff]/gu;
const LATIN = /[A-Za-z]/g;
const ARABIC = /\p{Script=Arabic}/gu;
// 句末句读：中文 / 日文标点，或模型偶尔混用的 ASCII 句号 / 阿拉伯问号
const SENTENCE_END = /[。！？.!?؟]/;
const LATIN_TARGET = /^(en|fr|de|es|pt)(-|_|$)/i;
const CJK_TARGET = /^(zh|ja|ko)(-|_|$)/i;
const ARABIC_TARGET = /^ar(-|_|$)/i;

const URL_TOKEN = /^(?:https?:\/\/|ftp:\/\/|mailto:|www\.)\S+$/i;
const PATH_TOKEN = /^(?:\/[\w.@+-]+(?:\/[\w.@%+-]+)+|[A-Za-z]:\\[^\s]+|(?:\.{1,2}\/)[\w.@%+-]+(?:\/[\w.@%+-]+)*)$/;
const CLI_LEAD = /^(?:\$\s*|>\s*)?(?:npm|npx|pnpm|yarn|bun|pip|pip3|python|python3|node|deno|git|gh|docker|podman|kubectl|helm|cargo|rustc|go|brew|apt|apt-get|dnf|yum|pacman|sudo|curl|wget|ssh|scp|rsync|chmod|chown|mkdir|rm|cp|mv|cd|ls|cat|grep|rg|sed|awk|find|make|cmake|mvn|gradle|dotnet|gcc|clang|uv|conda|poetry|composer|gem|bundle|terraform|aws|gcloud|az|sqlite3|psql|mysql|redis-cli)\s+/i;
const CLI_SYNTAX = /(?:^|\s)--?[A-Za-z0-9][A-Za-z0-9-]*|\s(?:install|add|remove|uninstall|run|exec|build|test|init|clone|checkout|commit|push|pull|fetch|merge|rebase|compose|apply|delete|create|deploy|publish|upgrade|update|search|info|list|start|stop|restart|status|diff|log|dlx)\b|@[a-z0-9-]+\/[a-z0-9._-]+|&&|\|\||\s\|\s|https?:\/\/|\/[\w.-]+/i;
const PROSE_STOP = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'have', 'has', 'had', 'do', 'does', 'did',
  'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'cannot',
  'sorry', 'please', 'thanks', 'thank',
  'that', 'which', 'who', 'whom', 'whose', 'because', 'although', 'though', 'while', 'whereas',
  'however', 'therefore', 'thus', 'unless', 'until', 'since', 'before', 'after', 'during',
  'through', 'between', 'among', 'under', 'over', 'into', 'onto', 'without', 'within', 'about', 'against', 'around',
  'there', 'here', 'they', 'them', 'their', 'we', 'our', 'you', 'your', 'he', 'she', 'it', 'its',
  'this', 'these', 'those', 'nobody', 'someone', 'everyone', 'something', 'anything', 'everything',
  'include', 'includes', 'including', 'never', 'always', 'waiting'
]);

function sameNormalized(a, b) {
  return String(a == null ? '' : a).replace(/\s+/g, ' ').trim() === String(b == null ? '' : b).replace(/\s+/g, ' ').trim();
}

function sameVerbatim(a, b) {
  if (sameNormalized(a, b)) return true;
  const fold = (s) => String(s == null ? '' : s)
    .replace(/[，、]/g, ',')
    .replace(/；/g, ';')
    .replace(/\s*([,;])\s*/g, '$1 ')
    .replace(/\s+/g, ' ')
    .trim();
  return fold(a) === fold(b);
}

// 中文译文里常在括号内原样保留原文拉丁学名 / 英文术语（如「灰狼（Canis lupus）」）。
// 仅在译文已有实质目标文字且括号内为较短术语（≤64 字符、≤8 词、不含句末标点）并原样出自原文时，
// 从外语占比分母中排除这些括号注释，不放过整句英文括号回显或只翻了开头几个字的残缺译文。
function stripVerbatimParens(src, out) {
  const normSrc = src.replace(/\s+/g, ' ');
  return out.replace(/[（(]([^()（）]{4,64})[）)]/g, (full, inner) => {
    if (/[.!?]/.test(inner)) return full;
    const clean = inner.replace(/\s+/g, ' ').trim();
    if (!clean || clean.split(/\s+/).length > 8) return full;
    return normSrc.includes(clean) ? '' : full;
  });
}

function stripWrappingPunct(tok) {
  return tok.replace(/^[([{"'`<]+|[)\]}"'`>,.;:]+$/g, '');
}

function isUrlOrPathToken(tok) {
  const s = stripWrappingPunct(tok);
  if (!s) return false;
  if (URL_TOKEN.test(s) || PATH_TOKEN.test(s)) return true;
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S+$/i.test(s);
}

function isIdentifierToken(tok) {
  const s = stripWrappingPunct(tok);
  if (!s || s.length < 2) return false;
  if (/^@[a-z0-9-]+\/[a-z0-9._-]+$/i.test(s)) return true;
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*){2,}$/.test(s)) return true;
  if (/^[A-Za-z_][\w-]*(?:::|\/)[A-Za-z0-9_.:/-]+$/.test(s)) return true;
  if (/^[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+$/.test(s)) return true;
  if (/^[A-Z][A-Z0-9_]{3,}$/.test(s)) return true;
  if (/^[a-z0-9]+(?:-[a-z0-9]+){2,}$/.test(s)) return true;
  if (/^[A-Za-z_][\w.-]*=[^\s]+$/.test(s)) return true;
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(s) && s.length >= 12) return true;
  if (/^[A-Z][a-z]+[A-Z][A-Za-z0-9]*$/.test(s) && s.length >= 12) return true;
  return false;
}

function hasProseStopword(text) {
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  for (let i = 0; i < words.length; i += 1) {
    if (PROSE_STOP.has(words[i])) return true;
  }
  return false;
}

// 识别明显应按原样保留的内容：作者名单、技术名词列表、命令行、网址、代码/包标识符。
// 保守判定：普通英文句子（含常见虚词/动词、句末散文句号或小写短句）不放行。
export function looksNoTranslateVerbatim(source) {
  const raw = String(source == null ? '' : source).trim();
  if (!raw) return false;

  // 1) 单个或多个纯网址 / 文件路径
  const wsTokens = raw.split(/\s+/);
  if (wsTokens.length >= 1 && wsTokens.every(isUrlOrPathToken)) return true;

  // 2) 单个或多个纯标识符（全限定类名、包名、常量、snake_case、kebab-case、命名空间等）
  if (wsTokens.length >= 1 && wsTokens.every(isIdentifierToken)) return true;

  // 3) 命令行（npm install ... / git ... / docker ... / pip ... 等）
  if (CLI_LEAD.test(raw) && CLI_SYNTAX.test(raw) && !/[!?]\s/.test(raw)) {
    const unquoted = raw.replace(/"[^"]*"|'[^']*'/g, ' ');
    if (!hasProseStopword(unquoted) && !/\.\s+[A-Z][a-z]+\s+[a-z]+/.test(unquoted)) return true;
  }

  // 4) 逗号 / 分号 / 竖线 / 中点 / 斜杠分隔的作者名单或技术名词列表
  const sepRe = /(?:\s*[;·•|]\s*|\s*,\s*(?:(?:and|&)\s+)?|\s+\/\s+)/;
  const parts = raw.split(sepRe).map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 3) {
    const trailingProsePeriod = /[a-z]{3,}\.$/.test(raw) && !/(?:et al|inc|ltd|corp|co|jr|sr|phd|md|js|ts|py|rs|io|ai)\.$/.test(raw.toLowerCase());
    if (!trailingProsePeriod && !hasProseStopword(raw)) {
      let totalWords = 0;
      let allValid = true;
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        if (part.length > 48 || /[a-z]{3,}\.\s+[A-Za-z]/.test(part)) {
          allValid = false;
          break;
        }
        const words = part.split(/\s+/).filter(Boolean);
        if (words.length === 0 || words.length > 5) {
          allValid = false;
          break;
        }
        // 多词项不能全是普通小写英文词（如 "cats meow" / "birds sing"），
        // 至少包含首字母大写的专名/人名、缩写、数字或技术符号（- / _ / . / + / #）。
        if (words.length >= 2 && words.every((w) => /^[a-z]+$/.test(w))) {
          allValid = false;
          break;
        }
        totalWords += words.length;
      }
      if (allValid && totalWords / parts.length <= 3.2) return true;
    }
  }
  return false;
}

// source-aware guard for short source echoes / refusals. looksForeignForTarget
// needs >=40 letters, which misses a short "Sorry, I can't help with that." or
// a one-sentence source echo. If the source is substantial and the output
// contains no target-script letters at all, it is not a usable translation.
// This intentionally does not judge mixed-language proper names: output with
// some target-script text is left to the calibrated script-ratio guard.
export function looksUntranslatedForTarget(source, translation, target) {
  const code = String(target == null ? '' : target);
  const src = String(source == null ? '' : source);
  const out = String(translation == null ? '' : translation);
  // 译文与原文相同（或仅中英文分隔标点本地化），且原文明显是名单、技术名词列表、命令、网址或标识符时，按无需翻译放行。
  if (src && sameVerbatim(src, out) && looksNoTranslateVerbatim(src)) return false;
  const cjk = (out.match(CJK) || []).length;
  const outForForeign = CJK_TARGET.test(code) && cjk >= 4 && src ? stripVerbatimParens(src, out) : out;
  if (looksForeignForTarget(outForForeign, target)) return true;
  if ((src.match(LETTER) || []).length < 40 || (out.match(LETTER) || []).length < 8) return false;
  const latin = (out.match(LATIN) || []).length;
  const arabic = (out.match(ARABIC) || []).length;
  if (CJK_TARGET.test(code)) return cjk === 0;
  if (LATIN_TARGET.test(code)) return latin === 0;
  if (ARABIC_TARGET.test(code)) return arabic === 0;
  return false;
}

export function looksForeignForTarget(text, target) {
  const code = String(target == null ? '' : target);
  if (!LATIN_TARGET.test(code) && !CJK_TARGET.test(code) && !ARABIC_TARGET.test(code)) return false;
  const value = String(text == null ? '' : text);
  const letters = (value.match(LETTER) || []).length;
  // 太短：按钮、标题、人名，信息不足，不判
  if (letters < 40) return false;
  const latin = (value.match(LATIN) || []).length;
  const cjk = (value.match(CJK) || []).length;
  const arabic = (value.match(ARABIC) || []).length;
  // 没有句末句读：更可能只是术语 / 人名清单，不判
  if (!SENTENCE_END.test(value)) return false;
  if (LATIN_TARGET.test(code)) {
    // 混了足够的拉丁字母：正常的英文译文（可能带中文专名、引用）
    if (latin / letters > 0.1) return false;
    // 不到六成是中日韩文字：不是“整段中文 / 日文 / 韩文”
    if (cjk / letters >= 0.6) return true;
    // 阿拉伯语目标源文回显 / 其他非拉丁文字：拉丁占比低且整段非目标文字
    return arabic / letters >= 0.8;
  }
  if (ARABIC_TARGET.test(code)) {
    if (cjk / letters >= 0.6) return true;
    return latin / letters >= 0.8 && arabic / letters < 0.1;
  }
  // 中日韩目标却整段拉丁 / 阿拉伯文：只抓几乎全非中日韩文字、
  // 足够长且有句末标点的回包。中文正文里保留 API / GitHub / 品牌名时，
  // 非中日韩文字占比远低于 0.8。
  return (latin + arabic) / letters >= 0.8;
}
