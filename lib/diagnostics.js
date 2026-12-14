// 页面诊断的脱敏工具（纯函数，不碰 DOM / chrome）。
// DT.diagnose 默认已不再采集页面文字预览与完整 URL；这里再给设置页一层兜底：
// 即使收到旧版内容脚本的完整报告，复制到剪贴板前也去掉 query / hash 与文字预览字段。
// 保留排查需要的结构字段：tag / cls / display / position / area / descend / length / lines /
// paragraph / skipByLength / alreadyTarget / reason / summary / placements 的 where / span / mode / cite 等。

// 页面文字 / 译文预览类的字段名：在报告任意层级出现都去掉（只删字段，不动计数与结构）。
const PREVIEW_KEYS = new Set([
  'text', 'directText', 'fullText', 'sourceText', 'firstText', 'translatedText', 'translation',
  'afterHtml', 'needle', 'src'
]);

// URL → origin + pathname（去掉 query / hash / 用户名密码）。
// file: 保留 file://+pathname；http(s) 保留协议+主机+路径；其它非层级协议（data: / blob: / javascript: 等）
// 的内容都可能含页面数据，只保留协议。
export function redactUrl(href) {
  const raw = String(href == null ? '' : href);
  try {
    const url = new URL(raw);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.origin + url.pathname;
    if (url.protocol === 'file:') return 'file://' + url.pathname;
    if (url.protocol === 'about:') return 'about:' + url.pathname;
    return url.protocol;
  } catch (err) {
    // 解析不了就退回到「第一个 ? 或 # 之前」，绝不把后段原样复制出去。
    return raw.replace(/[?#][\s\S]*$/, '');
  }
}

function stripPreviews(value) {
  if (Array.isArray(value)) return value.map(stripPreviews);
  if (value && typeof value === 'object') {
    const out = {};
    Object.keys(value).forEach((key) => {
      if (PREVIEW_KEYS.has(key)) return;
      out[key] = stripPreviews(value[key]);
    });
    return out;
  }
  return value;
}

// 返回脱敏后的新对象（不改调用方手里的原报告）；输入不是对象时原样返回。
export function redactDiagnostic(report) {
  if (!report || typeof report !== 'object') return report;
  const out = stripPreviews(report);
  if (out && !Array.isArray(out)) {
    if (typeof out.url === 'string') out.url = redactUrl(out.url);
    // 输出一定是脱敏过的（即使输入来自旧版内容脚本，原本标着 redacted:false）。
    out.redacted = true;
  }
  return out;
}
