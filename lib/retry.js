// 请求可靠性的纯函数与默认策略（不读 chrome / window，可直接 node 单测）。
//
// - Retry-After：按 RFC 9110 支持「秒数」与 HTTP-date；无效返回 null。
// - 退避：指数增长 + equal jitter（随机落在 [exp*(1-ratio), exp]），避免一批请求同时重试。
// - 上限：服务端可能给出几十分钟的 Retry-After，等待必须封顶；实际是否重试还由调用方的
//   绝对 deadline 决定（剩余时间不够等待 + 一次尝试就停止）。
//
// 默认值是保守估计，不是实测基线；测试可以临时调整 RETRY_POLICY / PAGE_BUDGET 后恢复。

import { stableTextHash } from './stable-hash.js';

export const RETRY_POLICY = {
  attempts: 3,            // 一个批次最多调用 chat 的次数（含首次）
  baseMs: 500,            // 指数退避基数
  maxMs: 8000,            // 单次指数退避上限
  jitterRatio: 0.5,       // equal jitter：等待时间在 [exp/2, exp] 之间
  retryAfterCapMs: 30000  // 服务端 Retry-After 上限
};

// 普通整页 / 阅读器翻译的两层滑动窗口付费预算（与字幕预算完全独立）。
// - 当前网页层：换网页（顶层 URL 去掉 # 后不同，含 ? 参数和 SPA 路由变化）或 5 分钟滑窗滑过后重新计数；
// - 整个标签页层：仅随 5 分钟滑窗恢复（取消永久累计上限），防反复跳转绕过限额。
// 两层同时生效，任一层用完都停止发新请求。无 tabId 的可信调用（弹窗随手翻译）不在此限。
export const PAGE_BUDGET = {
  windowMs: 5 * 60 * 1000,
  windowRequests: 180,
  windowChars: 240000,
  tabWindowRequests: 720,
  tabWindowChars: 960000
};

const MAX_PAGE_WIN_ENTRIES = 2000;

function budgetNum(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

// 规范化顶层网页地址并取摘要：保留协议 / 域名 / 路径 / ?参数，只忽略 # 后的片段。
// 账本里只存摘要（h1:<32hex>），不存原始 URL。
export function pageBudgetUrlKey(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    parsed.hash = '';
    return stableTextHash(parsed.href, 'page-budget-url');
  } catch {
    const hashAt = value.indexOf('#');
    const stripped = hashAt >= 0 ? value.slice(0, hashAt) : value;
    return stripped ? stableTextHash(stripped, 'page-budget-url') : '';
  }
}

function normalizeWindowBucket(saved, now) {
  const rawWin = Array.isArray(saved && saved.win) ? saved.win : [];
  const win = rawWin
    .filter((one) => one && Number.isFinite(Number(one.t)) && Number.isFinite(Number(one.r)))
    .map((one) => ({ t: Number(one.t), r: budgetNum(one.r, 0), c: budgetNum(one.c, 0) }))
    .filter((one) => one.r > 0 || one.c > 0)
    .sort((a, b) => a.t - b.t)
    .slice(-MAX_PAGE_WIN_ENTRIES);
  return {
    at: budgetNum(saved && saved.at, now || 0),
    win
  };
}

export function createPageBudgetState(now, saved, pageKey = '') {
  const key = typeof pageKey === 'string' ? pageKey : '';
  if (saved && saved.v === 2 && saved.page && saved.tab) {
    const storedKey = typeof saved.pageKey === 'string' ? saved.pageKey : '';
    const tab = normalizeWindowBucket(saved.tab, now);
    const samePage = !key || !storedKey || storedKey === key;
    const page = samePage ? normalizeWindowBucket(saved.page, now) : { at: now || 0, win: [] };
    return {
      v: 2,
      pageKey: key || storedKey,
      page,
      tab
    };
  }
  // 兼容旧版 session 快照（无 page/tab 分层）：将其滑窗迁入 tab 层，避免升级重启丢失窗口用量。
  const legacyTab = saved && Array.isArray(saved.win) ? normalizeWindowBucket(saved, now) : { at: now || 0, win: [] };
  return {
    v: 2,
    pageKey: key,
    page: { at: now || 0, win: [] },
    tab: legacyTab
  };
}

// 顶层网页切换时重置当前网页层（保留标签页层）；刷新同一网址或仅 # 变化不重置。
export function syncPageBudgetUrl(state, pageKey, now) {
  if (!state || !pageKey) return false;
  if (!state.pageKey) {
    state.pageKey = pageKey;
    return true;
  }
  if (state.pageKey === pageKey) return false;
  state.pageKey = pageKey;
  state.page = { at: now || 0, win: [] };
  return true;
}

function pruneWindowBucket(bucket, now, windowMs) {
  const cutoff = now - windowMs;
  if (bucket.win.length && bucket.win[0].t <= cutoff) {
    bucket.win = bucket.win.filter((one) => one.t > cutoff);
  }
  let requests = 0;
  let chars = 0;
  for (let i = 0; i < bucket.win.length; i += 1) {
    requests += bucket.win[i].r;
    chars += bucket.win[i].c;
  }
  return { requests, chars };
}

function checkWindowCapacity(bucket, now, need, maxRequests, maxChars, windowMs) {
  const totals = pruneWindowBucket(bucket, now, windowMs);
  if (totals.requests + need.r <= maxRequests && totals.chars + need.c <= maxChars) {
    return { ok: true, waitMs: 0 };
  }
  if (need.r > maxRequests || need.c > maxChars) {
    return { ok: false, waitMs: 0 };
  }
  let remR = totals.requests;
  let remC = totals.chars;
  for (let i = 0; i < bucket.win.length; i += 1) {
    remR -= bucket.win[i].r;
    remC -= bucket.win[i].c;
    if (remR + need.r <= maxRequests && remC + need.c <= maxChars) {
      return { ok: false, waitMs: Math.max(1, bucket.win[i].t + windowMs - now) };
    }
  }
  return { ok: false, waitMs: 0 };
}

// 两层联合预留：两层都满足时同时记账并返回凭证；任一层不足则都不扣，返回 { ok:false, scope, retryAfterMs }。
export function pageBudgetReserve(state, now, cost, rule) {
  const r = rule || PAGE_BUDGET;
  if (!state || !state.page || !state.tab) return { ok: false, scope: 'page', retryAfterMs: 0 };
  const windowMs = Math.max(1, budgetNum(r.windowMs, PAGE_BUDGET.windowMs));
  const pageReqMax = budgetNum(r.windowRequests, PAGE_BUDGET.windowRequests);
  const pageCharMax = budgetNum(r.windowChars, PAGE_BUDGET.windowChars);
  const tabReqMax = budgetNum(r.tabWindowRequests, PAGE_BUDGET.tabWindowRequests);
  const tabCharMax = budgetNum(r.tabWindowChars, PAGE_BUDGET.tabWindowChars);
  const need = {
    r: Math.max(1, Math.ceil(budgetNum(cost && cost.requests, 1))),
    c: Math.max(0, Math.ceil(budgetNum(cost && cost.chars, 0)))
  };
  const pageCheck = checkWindowCapacity(state.page, now, need, pageReqMax, pageCharMax, windowMs);
  const tabCheck = checkWindowCapacity(state.tab, now, need, tabReqMax, tabCharMax, windowMs);
  if (!tabCheck.ok) {
    const waitMs = tabCheck.waitMs > 0 && pageCheck.waitMs > 0
      ? Math.max(tabCheck.waitMs, pageCheck.waitMs)
      : tabCheck.waitMs;
    return { ok: false, scope: 'tab', retryAfterMs: waitMs };
  }
  if (!pageCheck.ok) {
    return { ok: false, scope: 'page', retryAfterMs: pageCheck.waitMs };
  }
  const pageEntry = { t: now, r: need.r, c: need.c };
  const tabEntry = { t: now, r: need.r, c: need.c };
  state.page.win.push(pageEntry);
  state.tab.win.push(tabEntry);
  if (state.page.win.length > MAX_PAGE_WIN_ENTRIES) state.page.win.splice(0, state.page.win.length - MAX_PAGE_WIN_ENTRIES);
  if (state.tab.win.length > MAX_PAGE_WIN_ENTRIES) state.tab.win.splice(0, state.tab.win.length - MAX_PAGE_WIN_ENTRIES);
  state.page.at = now;
  state.tab.at = now;
  return { ok: true, entry: { page: pageEntry, tab: tabEntry } };
}

export function pageBudgetSettle(state, entry, actualRequests, now) {
  if (!state || !entry) return;
  const actual = Math.max(0, Math.ceil(budgetNum(actualRequests, 0)));
  for (const [bucket, item] of [[state.page, entry.page], [state.tab, entry.tab]]) {
    if (!bucket || !item) continue;
    if (actual === 0) {
      const idx = bucket.win.indexOf(item);
      if (idx >= 0) bucket.win.splice(idx, 1);
      item.r = 0;
      item.c = 0;
    } else {
      item.r = actual;
    }
    bucket.at = now || bucket.at;
  }
}

export function pageBudgetSnapshot(state) {
  if (!state || !state.page || !state.tab) {
    return { v: 2, pageKey: '', page: { at: 0, win: [] }, tab: { at: 0, win: [] } };
  }
  return {
    v: 2,
    pageKey: typeof state.pageKey === 'string' ? state.pageKey : '',
    page: {
      at: state.page.at,
      win: state.page.win.map((one) => ({ t: one.t, r: one.r, c: one.c }))
    },
    tab: {
      at: state.tab.at,
      win: state.tab.win.map((one) => ({ t: one.t, r: one.r, c: one.c }))
    }
  };
}

export function formatBudgetWaitZh(retryAfterMs) {
  const ms = Number(retryAfterMs);
  if (!Number.isFinite(ms) || ms <= 0) return '';
  if (ms >= 60000) return '约 ' + Math.ceil(ms / 60000) + ' 分钟';
  return '约 ' + Math.max(1, Math.ceil(ms / 1000)) + ' 秒';
}

export function pageBudgetMessage(scope, retryAfterMs) {
  const wait = formatBudgetWaitZh(retryAfterMs);
  if (scope === 'tab') {
    return wait
      ? '当前标签页翻译请求已达上限，已暂停自动翻译（' + wait + '后自动继续）'
      : '当前标签页翻译请求已达上限，已暂停自动翻译';
  }
  return wait
    ? '当前网页翻译请求已达上限，已暂停自动翻译（' + wait + '后自动继续，切换网页可立即翻译）'
    : '当前网页翻译请求已达上限，已暂停自动翻译';
}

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
