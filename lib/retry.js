// 请求可靠性的纯函数与默认策略（不读 chrome / window，可直接 node 单测）。
//
// - Retry-After：按 RFC 9110 支持「秒数」与 HTTP-date；无效返回 null。
// - 退避：指数增长 + equal jitter（随机落在 [exp*(1-ratio), exp]），避免一批请求同时重试。
// - 上限：服务端可能给出几十分钟的 Retry-After，等待必须封顶；实际是否重试还由调用方的
//   绝对 deadline 决定（剩余时间不够等待 + 一次尝试就停止）。
//
// 默认值是保守估计，不是实测基线；测试可以临时调整 RETRY_POLICY / PAGE_BUDGET 后恢复。

export const RETRY_POLICY = {
  attempts: 3,            // 一个批次最多调用 chat 的次数（含首次）
  baseMs: 500,            // 指数退避基数
  maxMs: 8000,            // 单次指数退避上限
  jitterRatio: 0.5,       // equal jitter：等待时间在 [exp/2, exp] 之间
  retryAfterCapMs: 30000  // 服务端 Retry-After 上限
};

// 普通整页 / 阅读器翻译的付费预算（与字幕预算完全独立，使用同一套滑窗纯函数）。
// 字幕预算只有视频页的 cacheScope 请求才走；这里覆盖所有带 tabId 的普通 translate。
// 5 分钟滑窗 + 单标签页会话总量同时限制请求次数和原文字符数；一次异常模型反复拆批 /
// 思考回退不会无限发付费请求。无 tabId 的可信调用（弹窗随手翻译）不在此限。
export const PAGE_BUDGET = {
  windowMs: 5 * 60 * 1000,
  windowRequests: 180,
  windowChars: 240000,
  tabRequests: 1800,
  tabChars: 2400000
};

// 解析 Retry-After 响应头，返回毫秒数（不封顶）；无效 / 缺失返回 null。
// 纯数字按秒解析（"120" = 120s）；其余交给 Date.parse 识别 HTTP-date。
export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const seconds = Number(text);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    return Math.round(seconds * 1000);
  }
  const at = Date.parse(text);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, at - Number(now));
}

// 指数退避 + equal jitter。attempt 从 1 开始（第一次失败后等待用 attempt=1）。
// random 可注入，便于单测断言区间。
export function computeBackoff(attempt, policy, random = Math.random) {
  const p = policy || RETRY_POLICY;
  const base = Math.max(0, Number(p.baseMs) || 0);
  const max = Math.max(base, Number(p.maxMs) || base || 0);
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  const exp = Math.min(max, base * Math.pow(2, n - 1));
  if (!exp) return 0;
  const ratio = Math.max(0, Math.min(1, p.jitterRatio === undefined ? 0.5 : Number(p.jitterRatio) || 0));
  let r = Number(random());
  if (!Number.isFinite(r)) r = 1;
  r = Math.max(0, Math.min(1, r));
  const low = exp * (1 - ratio);
  return Math.round(low + r * (exp - low));
}

// 一次重试前的等待时间：有服务端 Retry-After 时尊重它（至少不小于指数退避），并按上限封顶；
// 没有时用指数退避 + 抖动。
export function retryDelayMs(opts = {}) {
  const policy = opts.policy || RETRY_POLICY;
  const attempt = Math.max(1, Math.floor(Number(opts.attempt) || 1));
  const backoff = computeBackoff(attempt, policy, opts.random || Math.random);
  const raw = opts.retryAfterMs;
  const server = raw === null || raw === undefined ? NaN : Number(raw);
  if (Number.isFinite(server) && server >= 0) {
    const cap = Math.max(0, Number(policy.retryAfterCapMs) || 0);
    return Math.min(Math.max(Math.ceil(server), backoff), cap);
  }
  return backoff;
}

// 绝对 deadline 的剩余毫秒数；没有有效 deadline 时视为无限。
export function remainingMs(deadline, now = Date.now()) {
  const d = Number(deadline);
  if (!Number.isFinite(d) || d <= 0) return Infinity;
  return d - Number(now);
}
