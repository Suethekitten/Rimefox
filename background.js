// Service worker：翻译中枢。所有请求只发生在后台，content script 不直接碰 API Key。
import { getConfig, saveConfig, activeConfig, styleById, providerChoices, resolveInputTarget, languageInfoFor, languageOptions, customLanguageFingerprint, normalizeTargetLang, styleFingerprint, normalizeIntensity, publicConfig, hotkeyLabel } from './lib/config.js';
import { systemPrompt, temperatureFor, promptFingerprint, hasKeepMarks } from './lib/prompt.js';
import { looksUntranslatedForTarget, looksNoTranslateVerbatim } from './lib/lang-guard.js';
import { chat, ApiError, CHAT_DEADLINE_MS } from './lib/provider.js';
import {
  RETRY_POLICY,
  PAGE_BUDGET,
  computeBackoff,
  retryDelayMs,
  remainingMs,
  pageBudgetUrlKey,
  createPageBudgetState,
  syncPageBudgetUrl,
  pageBudgetReserve,
  pageBudgetSettle,
  pageBudgetSnapshot,
  pageBudgetMessage
} from './lib/retry.js';
import { parseArray, parseAlignedArray, parseArrayFromReasoning, isRunaway, normalizeTranslationBreaks, leaksWrapper } from './lib/parse.js';
import {
  matchGlossary,
  normalizeGlossary,
  createHitFingerprint,
  upsertGlossaryEntry,
  GLOSSARY_MAX
} from './lib/glossary.js';
import { createProfessionalEngine } from './lib/professional/engine.js';
import { reviewHighRisk } from './lib/professional/review.js';
import { aiContextPrompt, aiContextForTexts, aiContextFingerprintData, aiContextStats } from './lib/ai-context.js';
import * as cache from './lib/cache.js';
import { accentHex, isDefaultAccent, sanitizeTranslationCss, typographyVars } from './lib/appearance.js';
import { matchesUrl, resolveSiteRule, hostListed } from './lib/site-rules.js';
import { providerById } from './lib/providers.js';
import { maskTexts, restoreText, optionsFromConfig } from './lib/privacy.js';
import { openWelcomePage, shouldOpenWelcome } from './lib/welcome.js';
import { createUsageStats } from './lib/usage.js';
import { INLINE_VERSION, inspectInline } from './lib/inline.js';
import { isTrustedBilibiliSubtitleUrl, isBilibiliVideoPage, SUBTITLE_FETCH_MAX_BYTES, readTextCapped } from './lib/subtitle-source.js';
import { SUBTITLE_BUDGET, SUBTITLE_BUDGET_ALL_TABS, createBudgetState, budgetReserve, budgetSettle, budgetRelease, budgetSnapshot } from './lib/subtitle-budget.js';
import { pdfCacheIdentity } from './lib/reader/pdf-cache.js';
import { configStore, LOCAL_SECRETS, SESSION_SECRETS } from './lib/config-storage.js';
import { authGuard, authErrorCode } from './lib/auth-state.js';
import { configFingerprint, createConfigBroadcaster } from './lib/config-broadcast.js';
import { OCR_NATIVE_HOST, OcrError } from './lib/ocr/protocol.js';
import { createNativeOcrSource } from './lib/ocr/native-source.js';
import { createOcrService } from './lib/ocr/service.js';
import { systemOcrPreviewChoice } from './lib/ocr/feature.js';

// 仅开发调试用的用量统计：只记数字，不记正文 / Key / Prompt / 原始响应
const usageStats = createUsageStats();

// 在途的翻译：缓存键 → Promise<{ value: 译文 | ''（无需翻译）| null（失败）, error }>，见 handleTranslate
const inflight = new Map();
// 句子对齐的旁路缓存（0.9.1）：键与翻译缓存相同，值 = 模型返回的 parts [{n,t}]。
// 不写进三层缓存、不改 makeKey / SCHEMA：旧缓存命中没有对齐就降级为行 / 段落级；
// service worker 重启后旁路表丢失，也只是悬停降级，不会让页面重翻。
const alignCache = new Map();
const ALIGN_CACHE_MAX = 4000;
function rememberAlign(key, parts) {
  if (!parts || !parts.length) return;
  if (alignCache.has(key)) alignCache.delete(key);
  alignCache.set(key, parts);
  while (alignCache.size > ALIGN_CACHE_MAX) alignCache.delete(alignCache.keys().next().value);
}

// ---------------- 并发闸门 ----------------
let running = 0;
let maxParallel = 3;
const pending = [];

function acquire() {
  return new Promise((resolve) => {
    if (running < maxParallel) {
      running += 1;
      resolve();
    } else {
      pending.push(resolve);
    }
  });
}

function release() {
  const next = pending.shift();
  if (next) next(); // 名额直接转交
  else running = Math.max(0, running - 1);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// 一条 translate 消息的统一绝对截止预算：排队、每批重试、思考回退、严格复核共用同一份时间。
// 必须小于 content/core.js 的 DT.send 190s 客户端超时，留出回包与释放余量。
// （导出对象便于测试临时调小，不要在生产代码里改它。）
export const TRANSLATE_LIMITS = { deadlineMs: CHAT_DEADLINE_MS };

// 与 content 约定的限流文案：N 按 retryAfterMs 向上取整，至少 1 秒。
function rateLimitText(retryAfterMs) {
  const seconds = Math.max(1, Math.ceil((Number(retryAfterMs) || 0) / 1000));
  return '接口限流，已暂停自动重试，请稍后再试（约 ' + seconds + ' 秒）';
}

// 预算耗尽统一错误：code=budget_exhausted 不可重试；具体是字幕预算还是普通整页预算由 detail 区分，
// 响应里的 errorCode 仍按原契约（字幕保持 subtitle_budget / subtitle_budget_unavailable）。
function budgetLimitError(message, detail) {
  const err = new ApiError(message || '本页翻译请求已达本页上限，已暂停自动翻译', 0, detail === undefined ? 'page-budget' : detail);
  err.code = 'budget_exhausted';
  err.retryable = false;
  return err;
}

// 批次最终因 429 失败时的统一标注：给 content 的 rateLimited / retryAfterMs 字段与中文文案。
function finalizeBatchError(err, attempts) {
  if (!err) return new ApiError('翻译失败', 0, '');
  if (Number(err.status) !== 429) return err;
  const headerMs = Number(err.retryAfterMs);
  const fallback = computeBackoff(Math.max(1, attempts || 1), RETRY_POLICY);
  const raw = Number.isFinite(headerMs) && headerMs > 0 ? headerMs : fallback;
  const cap = Math.max(1000, Number(RETRY_POLICY.retryAfterCapMs) || 30000);
  const ms = Math.min(Math.max(1000, Math.round(raw)), cap);
  err.retryAfterMs = ms;
  err.rateLimited = true;
  err.retryable = false;
  // 响应里的 errorCode 统一由 handleTranslate 按优先级计算；这里给内部错误一个稳定 code。
  err.code = 'rate_limited';
  err.message = rateLimitText(ms);
  err.detail = '';
  return err;
}

// Match terms and professional context against the actual translatable wording,
// not marker bytes. Opaque k atoms stay empty: no local protected value is read.
function inlineVisible(text) {
  const checked = inspectInline(text, text);
  return checked.ok ? checked.text : '';
}

// 语言判断只看可翻译正文，不把 <kN> 里的链接标签 / 引用 / notranslate 当成译文。
function inlineStripped(text) {
  const checked = inspectInline(text, text);
  return checked.ok ? checked.stripped : '';
}

// 译文一侧的同一口径：按原文校验后去掉原子与标记。结构不合法时返回空串，交给随后的行内校验报错。
function inlineOutputStripped(source, output) {
  const checked = inspectInline(source, output);
  return checked.ok ? checked.stripped : '';
}

// 语言守卫口径：以 stripped（不含不可变 <kN> 原子）为主，但若源文 <kN> 内含可译链接标签（<fM>）
// 且译文确实翻译了该标签（如 <k1><f4>dog</f4></k1> → <k1><f4>家犬</f4></k1>），把这对已翻译的标签
// 纳入语言判断，避免「物种名在链接内 + 括号里全是拉丁学名」被误判为语言不符；原样保留的链接标签继续忽略。
function langGuardPair(sourceText, outputText, sourceState, outputState) {
  if (!sourceState || !sourceState.ok || !outputState || !outputState.ok) {
    return { source: sourceText, output: String(outputText == null ? '' : outputText) };
  }
  const srcParts = [sourceState.stripped];
  const outParts = [outputState.stripped];
  const srcMutable = new Set();
  (sourceState.ranges || []).forEach((r) => {
    if (r.parent && r.parent.startsWith('k')) srcMutable.add(Number(r.parent.slice(1)));
  });
  if (srcMutable.size) {
    const srcAtoms = new Map((sourceState.atoms || []).map((a) => [a.id, a.text]));
    for (const atom of outputState.atoms || []) {
      if (!srcMutable.has(atom.id)) continue;
      const before = String(srcAtoms.get(atom.id) || '').replace(/\s+/g, ' ').trim();
      const after = String(atom.text || '').replace(/\s+/g, ' ').trim();
      if (after && after !== before) {
        if (before) srcParts.push(before);
        outParts.push(after);
      }
    }
  }
  return { source: srcParts.join(' '), output: outParts.join(' ') };
}

// 明显是一段正文（而不是按钮 / 标签 / 缩写）才把空回包、超长回包算模型失败。
// 长度和句末标点都要有：短文本可能本来就不需要翻译，不能因此报错。
function isSubstantialSource(text) {
  const value = String(text == null ? '' : text);
  const letters = (value.match(/\p{L}/gu) || []).length;
  if (letters < 40) return false;
  if (/[。！？.!?؟]/.test(value)) return true;
  return value.trim().split(/\s+/).length >= 8;
}

// style：趣味翻译风格（lib/config.js 的 STYLES），普通翻译为 'plain'
// policy：{ languageInfo, intensity, aiContext }，只影响提示词与缓存身份，不额外发起请求。
// inlineProtocol：A 的 <fN> 行内语义协议；与 B 的 languageInfo / intensity / aiContext 同时生效。
// spend：字幕预算或普通整页预算的预支器；deadline：整条消息共享的绝对截止时间戳。
async function translateBatchWithRetry(texts, target, cfg, style, glossary, privacyMasked, align, professional, inlineProtocol, policy, spend, deadline, maxAttemptsOverride) {
  let attempt = 0;
  let lastErr = null;
  const temperature = temperatureFor(cfg, style);
  let mismatch = false;
  const maxAttempts = Math.max(1, Number(maxAttemptsOverride || RETRY_POLICY.attempts) || 3);
  // 本批命中的用户术语（没命中就是空数组，提示词里不会多出术语段）
  const hits = matchGlossary(glossary, inlineProtocol ? texts.map(inlineVisible) : texts);
  const professionalPrompt = professional.prompt(texts, hits);
  const promptOptions = {
    languageInfo: policy && policy.languageInfo,
    intensity: policy && policy.intensity,
    inlineMarked: !!inlineProtocol,
    // 医学 / 专业 profile 自己会带上下文（含相邻段落）；不要让同一次请求出现两份上下文块。
    contextInstructions: policy && policy.aiContext && !professional.enabled
      ? aiContextPrompt(policy.aiContext, texts, { prepared: true })
      : ''
  };
  // 段落里有网页标明不翻译的内容（<kN> 保留标记）：提示词加一段「原样照抄」
  const keepMarked = hasKeepMarks(texts);
  while (attempt < maxAttempts && !mismatch) {
    attempt += 1;
    if (attempt > 1) usageStats.retry();
    const meta = {};
    let reserved = null;
    try {
      // 付费请求：发之前先占额度（一次 chat 最多 2 次 HTTP），发完按实际次数回填。
      // 额度不够就抛，本轮不发送；调用方会把它当成整批失败并通知内容脚本停掉自动翻译。
      if (spend) {
        reserved = spend.reserve(MAX_HTTP_PER_CHAT, texts.reduce((n, one) => n + String(one || '').length, 0));
        if (!reserved) throw spend.limitError();
      }
      const active = activeConfig(cfg);
      const raw = await chat({
        ...authGuard(cfg),
        meta,
        engine: active.engine,
        baseUrl: active.baseUrl,
        apiKey: active.apiKey,
        model: active.model,
        temperature,
        thinkingMode: cfg.thinkingMode,
        thinkingExtra: cfg.thinkingExtra,
        maxTokens: Math.min(8000, 512 + texts.join('').length * 2),
        timeoutMs: Number(cfg.timeoutMs) || 60000,
        deadline,
        messages: [
          { role: 'system', content: systemPrompt(target, style, hits, cfg.customPrompt, privacyMasked, align, keepMarked, professionalPrompt, promptOptions) },
          { role: 'user', content: JSON.stringify(texts) }
        ]
      });
      // align：模型被要求返回 {parts:[{n,t}]}；解析失败一律退回普通字符串数组（页面照常显示）
      const parsed = align ? parseAlignedArray(raw, texts.length) : parseArray(raw, texts.length);
      if (parsed) return align ? parsed : { texts: parsed, aligns: parsed.map(() => null) };
      usageStats.discard();
      // 错误信息带上 finish_reason 和长度：一眼看出是被截断（length）还是格式不对，不只截一段原始返回
      lastErr = new ApiError(
        '模型没有按 JSON 数组返回（finish_reason=' + (meta.finishReason || '未知') + '，content ' + String(raw).length + ' 字）',
        0,
        String(raw).slice(0, 120)
      );
      // 多条时条数对不上（模型合并/拆分了段落）：整批原样重试多半还是对不上，
      // 每次又要等完整生成。跳出重试，下面对半拆开
      mismatch = texts.length > 1;
    } catch (err) {
      // 预算用尽不是模型错误：不重试、不拆批，直接把这条原因交回去。
      if (err && (err.code === 'budget_exhausted' || err.detail === 'subtitle-budget' || err.detail === 'page-budget')) throw err;
      // content 为空、但思考过程里有答案（推理模型偶尔把最终数组写进 reasoning_content）：从里面捞
      if (err && err.code === 'empty_content') {
        const salvaged = parseArrayFromReasoning(err.reasoningText, texts);
        if (salvaged) return { texts: salvaged, aligns: salvaged.map(() => null) };
      }
      lastErr = err;
      const status = err && err.status ? err.status : 0;
      // 截止时间到期等明确不可重试的错误（retryable=false）立即停止，不再叠加尝试。
      const retriable = !!(err && err.retryable !== false) && (status === 0 || status === 429 || status >= 500);
      if (!retriable) {
        usageStats.failure();
        throw err;
      }
    } finally {
      if (spend) spend.settle(reserved, meta.http || 0);
      // HTTP 次数包含 thinking 二次请求；usage 包含“成功但内容为空 / 解析失败”的响应
      if (meta.http) usageStats.request(meta.http);
      (meta.usages || []).forEach(function (usage) {
        usageStats.response(usage);
      });
      (meta.finishReasons || []).forEach(function (reason) {
        usageStats.finish(reason);
      });
    }
    if (attempt >= maxAttempts || mismatch) break;
    // 重试前按 Retry-After（429）或指数退避 + 抖动决定等待；剩余截止预算不够就停止。
    const now = Date.now();
    // 429 与 5xx（如 503 Service Unavailable）都可以带 Retry-After，统一尊重并封顶。
    const headerMs = lastErr && lastErr.retryAfterMs !== null && lastErr.retryAfterMs !== undefined && Number.isFinite(Number(lastErr.retryAfterMs))
      ? Number(lastErr.retryAfterMs)
      : null;
    const wait = retryDelayMs({ attempt, retryAfterMs: headerMs, policy: RETRY_POLICY });
    if (Number.isFinite(Number(deadline)) && Number(deadline) - now <= wait) {
      if (lastErr) lastErr.retryable = false;
      break;
    }
    await sleep(wait);
  }
  if (mismatch) {
    usageStats.split();
    // 两半依次翻（各自带重试），拆到单条为止。放在重试循环外面：
    // 一半失败时保留另一半已经拿到的结果，不能把整批全丢掉重来；
    // 也避免一次拆批瞬间绕过并发闸门。
    const mid = Math.ceil(texts.length / 2);
    let left = null;
    let right = null;
    let leftErr = null;
    let rightErr = null;
    try {
      left = await translateBatchWithRetry(texts.slice(0, mid), target, cfg, style, glossary, privacyMasked, align, professional, inlineProtocol, policy, spend, deadline);
    } catch (err) {
      leftErr = err;
    }
    try {
      right = await translateBatchWithRetry(texts.slice(mid), target, cfg, style, glossary, privacyMasked, align, professional, inlineProtocol, policy, spend, deadline);
    } catch (err) {
      rightErr = err;
    }
    if (left && right) return { texts: left.texts.concat(right.texts), aligns: left.aligns.concat(right.aligns) };
    if (!left && !right) throw leftErr || rightErr || new ApiError('翻译失败', 0, '');
    const out = new Array(texts.length).fill(null);
    const outAligns = new Array(texts.length).fill(null);
    const outErrors = new Array(texts.length).fill(null);
    if (left) left.texts.forEach((value, i) => { out[i] = value; outAligns[i] = left.aligns[i] || null; });
    else for (let i = 0; i < mid; i += 1) outErrors[i] = leftErr || new ApiError('其中一部分译文失败，稍后重试', 0, '');
    if (right) right.texts.forEach((value, i) => { out[mid + i] = value; outAligns[mid + i] = right.aligns[i] || null; });
    else for (let i = mid; i < texts.length; i += 1) outErrors[i] = rightErr || new ApiError('其中一部分译文失败，稍后重试', 0, '');
    // errors：失败那一半的真实原因（可能是最终 429），供上层区分 rate_limited 与其它失败。
    return { texts: out, aligns: outAligns, errors: outErrors };
  }
  usageStats.failure();
  throw finalizeBatchError(lastErr || new ApiError('翻译失败', 0, ''), attempt);
}

// 服务商错误原文会转给内容脚本并显示在网页可读的 toast 里：先抹掉看起来像密钥的串，
// 回显 Key 的 401 不能把 Key 放进页面（QA F6）。
function redactSecrets(text) {
  return String(text || '')
    .replace(/\b(?:sk|pk|rk|ak)-[A-Za-z0-9_\-]{8,}/g, '[密钥已隐藏]')
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+\/=\-]{8,}/gi, '[密钥已隐藏]')
    .replace(/\b(api[_-]?key|key|token|secret|authorization)(["'\s:=]+)[A-Za-z0-9._~+\/=\-]{12,}/gi, '$1$2[已隐藏]')
    .replace(/[A-Za-z0-9_\-]{32,}/g, '[已隐藏]');
}
function describeError(err) {
  if (!err) return '未知错误';
  if (err instanceof ApiError) {
    return redactSecrets(err.detail ? err.message + '（' + redactSecrets(err.detail.replace(/\s+/g, ' ')).slice(0, 120) + '）' : err.message);
  }
  return redactSecrets(err.message || String(err));
}

// ---------------- 主流程 ----------------
// 缓存键里的域名：取发消息的那个框架（iframe 里的内容按 iframe 自己的站点算）。
// 扩展自己的页面（弹窗随手翻译）得到的是扩展 ID，同样单独一格
function hostOf(sender) {
  const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
  try {
    return new URL(url).hostname;
  } catch (err) {
    return '';
  }
}

// 续翻按顶层标签页记录（含端口），不用缓存所用的发送框架域名。
function resumeHost(tab) {
  try {
    return new URL(tab.url).host;
  } catch (err) {
    return '';
  }
}

// ---------------- 字幕付费预算 ----------------
// 按标签页记账，不按页面自报的身份（bvid / cid / id_str / cacheScope）：这些字段页面脚本都能伪造，
// 内容脚本又跑在网页进程里，无法证明“这条字幕元数据来自播放器”。费用边界只能放在后台。
// 计数在**每次实际 HTTP 发送前**预留、发送后回填（provider 一次 chat 最多发 2 次）；批量另按字符数记账。
// 账本写进 storage.session（窗口也写），service worker 被回收后限额不会从零开始。
const subtitleBudgets = new Map(); // tabId / 'global' → Promise<state>
const SUBTITLE_BUDGET_MARK = 'subtitle-budget:';
const SUBTITLE_BUDGET_GLOBAL = 'global';
const MAX_HTTP_PER_CHAT = 2; // lib/provider.js：思考参数回退时最多发 2 次

// 字幕请求的发送方场景：只认扩展自己的视频页（YouTube / Bilibili）。
// 页面脚本发不了 chrome.runtime 消息，但消息里的 cacheScope / 身份字段一律不可信；
// 这里按标签页 URL 认场景，不按消息内容认。
function subtitleSceneOf(sender) {
  const url = String((sender && (sender.url || (sender.tab && sender.tab.url))) || '');
  if (!url) return '';
  if (isBilibiliVideoPage(url)) return 'bilibili';
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch (err) {
    return '';
  }
  if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' || host === 'www.youtube-nocookie.com') {
    return 'youtube';
  }
  return '';
}

function subtitleBudgetSlot(sender) {
  return sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
}

// 返回 Promise 并缓存在 Map 里：并发的翻译消息不会各建一份状态。
function subtitleBudgetFor(slot) {
  if (slot === null) return null;
  const hit = subtitleBudgets.get(slot);
  if (hit) return hit;
  const key = SUBTITLE_BUDGET_MARK + slot;
  const loading = (async () => {
    const got = await chrome.storage.session.get(key);
    return createBudgetState(Date.now(), got[key]);
  })().catch(() => {
    // 只有成功读取且没有记录时才从零开始。读失败允许下一次请求重读。
    if (subtitleBudgets.get(slot) === loading) subtitleBudgets.delete(slot);
    return null;
  });
  subtitleBudgets.set(slot, loading);
  return loading;
}

const subtitleBudgetSavedAt = new Map();
const subtitleBudgetWrites = new Map(); // slot → 串行化写队列：两次写并发时旧的快照不能盖掉新的
function saveSubtitleBudget(slot, state, force) {
  if (slot === null || !state) return;
  const now = Date.now();
  if (!force && now - (subtitleBudgetSavedAt.get(slot) || 0) < 1000) return; // 一个批量里不要每发一次就写一次
  subtitleBudgetSavedAt.set(slot, now);
  const key = SUBTITLE_BUDGET_MARK + slot;
  const snap = budgetSnapshot(state); // 此刻的快照；写队列按顺序落盘，后写的计数只会更大
  const prev = subtitleBudgetWrites.get(slot) || Promise.resolve();
  const next = prev.then(() => chrome.storage.session.set({ [key]: snap })).catch(() => {});
  subtitleBudgetWrites.set(slot, next);
}

// 一次字幕翻译请求的预支器：先占额度再发，发送后按实际次数回填。
async function subtitleSpendFor(sender) {
  const slot = subtitleBudgetSlot(sender);
  if (slot === null) return null;
  const tabState = await subtitleBudgetFor(slot);
  if (!tabState) return null;
  const globalState = await subtitleBudgetFor(SUBTITLE_BUDGET_GLOBAL);
  if (!globalState) return null;
  let stopped = false;
  const persist = (force) => {
    saveSubtitleBudget(slot, tabState, force);
    saveSubtitleBudget(SUBTITLE_BUDGET_GLOBAL, globalState, force);
  };
  return {
    detail: 'subtitle-budget',
    message: '字幕翻译请求已达本页上限，已暂停自动翻译',
    limitError() { return budgetLimitError('字幕翻译请求已达本页上限，已暂停自动翻译', 'subtitle-budget'); },
    blocked() { return stopped; },
    reserve(requests, chars) {
      if (stopped) return null;
      const now = Date.now();
      const cost = { requests: requests || MAX_HTTP_PER_CHAT, chars: chars || 0 };
      const tab = budgetReserve(tabState, now, cost, SUBTITLE_BUDGET);
      if (!tab) {
        stopped = true;
        persist(true);
        return null;
      }
      const all = budgetReserve(globalState, now, cost, SUBTITLE_BUDGET_ALL_TABS);
      if (!all) {
        budgetRelease(tabState, tab); // 跨标签页额度不够：台账退回去
        stopped = true;
        persist(true);
        return null;
      }
      return { tab: tab, global: all };
    },
    settle(entry, actual) {
      if (!entry) return;
      const now = Date.now();
      budgetSettle(tabState, entry.tab, actual, now);
      budgetSettle(globalState, entry.global, actual, now);
      persist(false);
    }
  };
}

// ---------------- 普通整页 / 阅读器付费预算 ----------------
// 与字幕预算完全独立的两层滑窗账本：只有带 tabId 的普通 translate（整页 / 划词 / 输入框 / 阅读器 / 严格复核）
// 才走这里，字幕请求仍只走 subtitle-budget:*，互不影响。
// - 当前网页层：按标签页顶层网址（忽略 #，保留 ?）摘要隔离，换网页或 SPA 切地址重置，刷新同一网址不重置；
//   网页内嵌 iframe 共用顶层网址，不另算一份。
// - 整个标签页层：仅随 5 分钟滑窗恢复（无永久累计封顶），反复跳转仍受控。
// 两层账本一并写 storage.session，service worker 被回收后保留，关闭标签页时一起清掉。
// 没有 tabId 的可信调用（扩展弹窗随手翻译，用户逐次触发）不在此限。
const pageBudgets = new Map(); // tabId → Promise<state>
const PAGE_BUDGET_MARK = 'page-budget:';

// 只采信浏览器提供的顶层标签页网址（忽略消息体自报的身份）。
// iframe（frameId > 0）强制归属顶层标签页网址；无 tab.url 的单测环境仅在顶层帧回退 sender.url。
function pageBudgetTopUrl(sender) {
  if (sender && sender.tab && typeof sender.tab.url === 'string' && sender.tab.url) return sender.tab.url;
  if (sender && !(sender.frameId > 0) && typeof sender.url === 'string' && sender.url) return sender.url;
  return '';
}

function pageBudgetFor(slot) {
  if (slot === null) return null;
  const hit = pageBudgets.get(slot);
  if (hit) return hit;
  const key = PAGE_BUDGET_MARK + slot;
  const loading = (async () => {
    const got = await chrome.storage.session.get(key);
    return createPageBudgetState(Date.now(), got[key], '');
  })().catch(() => {
    // 只有成功读取且没有记录时才从零开始；读失败允许下一次请求重读（当下先失败关闭）。
    if (pageBudgets.get(slot) === loading) pageBudgets.delete(slot);
    return null;
  });
  pageBudgets.set(slot, loading);
  return loading;
}

const pageBudgetSavedAt = new Map();
const pageBudgetWrites = new Map(); // slot → 串行化写队列
const pageBudgetTimers = new Map();
function writePageBudgetNow(slot, state) {
  const now = Date.now();
  pageBudgetSavedAt.set(slot, now);
  if (pageBudgetTimers.has(slot)) {
    clearTimeout(pageBudgetTimers.get(slot));
    pageBudgetTimers.delete(slot);
  }
  const key = PAGE_BUDGET_MARK + slot;
  const snap = pageBudgetSnapshot(state);
  const prev = pageBudgetWrites.get(slot) || Promise.resolve();
  const next = prev.then(() => chrome.storage.session.set({ [key]: snap })).catch(() => {});
  pageBudgetWrites.set(slot, next);
}
function savePageBudget(slot, state, force) {
  if (slot === null || !state) return;
  const now = Date.now();
  const last = pageBudgetSavedAt.get(slot) || 0;
  if (!force && now - last < 1000) {
    // 一个批量里不要每发一次就写一次，但补一个尾写：最后一次计数最迟 1s 内落盘，
    // 不会因为节流期间的 service worker 回收而丢掉这一秒内的用量。
    if (!pageBudgetTimers.has(slot)) {
      const timer = setTimeout(() => {
        pageBudgetTimers.delete(slot);
        if (pageBudgets.has(slot)) writePageBudgetNow(slot, state);
      }, 1000 - (now - last));
      pageBudgetTimers.set(slot, timer);
    }
    return;
  }
  writePageBudgetNow(slot, state);
}

async function pageSpendFor(sender) {
  const slot = subtitleBudgetSlot(sender);
  if (slot === null) return null;
  const state = await pageBudgetFor(slot);
  if (!state) return null;
  const pageKey = pageBudgetUrlKey(pageBudgetTopUrl(sender));
  if (syncPageBudgetUrl(state, pageKey, Date.now())) savePageBudget(slot, state, false);
  let stopped = false;
  let limitScope = '';
  let limitRetryAfterMs = 0;
  const persist = (force) => savePageBudget(slot, state, force);
  return {
    detail: 'page-budget',
    message: pageBudgetMessage('page', 0),
    scope() { return limitScope; },
    retryAfterMs() { return limitRetryAfterMs; },
    limitError() {
      const scope = limitScope || 'page';
      const err = budgetLimitError(pageBudgetMessage(scope, limitRetryAfterMs), '');
      err.budgetScope = scope;
      err.budgetRetryAfterMs = limitRetryAfterMs;
      return err;
    },
    blocked() { return stopped; },
    reserve(requests, chars) {
      if (stopped) return null;
      const now = Date.now();
      const cost = { requests: requests || MAX_HTTP_PER_CHAT, chars: chars || 0 };
      const outcome = pageBudgetReserve(state, now, cost, PAGE_BUDGET);
      if (!outcome.ok) {
        stopped = true;
        limitScope = outcome.scope || 'page';
        limitRetryAfterMs = outcome.retryAfterMs || 0;
        persist(true);
        return null;
      }
      return { page: outcome.entry };
    },
    settle(entry, actual) {
      if (!entry) return;
      pageBudgetSettle(state, entry.page, actual, Date.now());
      persist(false);
    }
  };
}

async function handleTranslate(msg, sender) {
  // 整条消息的统一绝对截止预算（排队 / 批处理 / 重试 / 思考回退 / 严格复核共用）。
  const deadline = Date.now() + TRANSLATE_LIMITS.deadlineMs;
  await cache.ready;
  const cacheEpoch = cache.epoch ? cache.epoch() : 0;
  const cfg = await getConfig();
  if (cfg.authPaused) return { credentialRevision: cfg.credentialRevision, ok: false, errorCode: 'auth_paused', error: '接口鉴权失败，翻译已暂停；请在设置中更新密钥或测试连接。', results: (msg.texts || []).map(() => null) };
  maxParallel = Math.max(1, Math.min(16, Number(cfg.concurrency) || 6));

  // 输入框翻译（0.9.0）：target 传 'auto' = 跟随页面语言（页面把 <html lang> 一起发来，语言表只有这里一份）。
  // noCache：输入框里多半是草稿或私信，翻完不写三层缓存，也不读（免得把别人/上次的草稿带回来）
  const noCache = msg.noCache === true;
  let target = msg.target === 'auto'
    ? resolveInputTarget(msg.target, msg.pageLang, cfg.customLanguages)
    : msg.target || cfg.targetLang;
  // 过期 / 被删除的自定义语言不能把空值或无效代码送进提示词 / 缓存；回退到配置里的有效目标。
  let languageInfo = languageInfoFor(target, cfg.customLanguages);
  if (!languageInfo) {
    target = normalizeTargetLang(cfg.targetLang, cfg.customLanguages);
    languageInfo = languageInfoFor(target, cfg.customLanguages);
  }
  const style = styleById(msg.style).value; // 不认识的风格按普通翻译
  const intensity = style === 'plain'
    ? 'standard'
    : normalizeIntensity(msg.intensity !== undefined ? msg.intensity : cfg.funIntensity);
  // 阅读器快照可能已落后于设置页；不得把新配置的结果写进旧配置的 PDF 缓存。
  if (msg.pdfCacheIdentity !== undefined && msg.pdfCacheIdentity !== await pdfCacheIdentity(cfg, target, style)) {
    return { ok: false, errorCode: 'config_changed', error: '翻译配置已变化，请重新翻译。' };
  }
  // AI 精翻：默认关闭；开启时只把有限上下文并进正常翻译请求，不额外发起复核。
  // 隐私脱敏开启时整段上下文都不发送（标题 / 章节也可能绕过脱敏），并记录降级。
  const aiContextEnabled = cfg.aiContextEnabled === true;
  const aiContextInput = aiContextEnabled && cfg.privacyEnabled !== true ? msg.documentContext : null;
  const contextOmitted = aiContextEnabled && cfg.privacyEnabled === true ? 'privacy' : '';
  const glossary = normalizeGlossary(cfg.glossary);
  const inlineProtocol = msg.inlineProtocol === INLINE_VERSION;
  // 字幕请求只看发送方场景（标签页地址），不看消息里自报的身份：
  // - Bilibili：缓存身份固定为文本（V8）；
  // - YouTube：缓存身份仍是原来的 platform|video|track|lang；
  // - 两个平台都按标签页 + 跨标签页计付费预算。
  const subtitleScene = subtitleSceneOf(sender);
  const subtitleRequest = subtitleScene !== '' && typeof msg.cacheScope === 'string' && /^[A-Za-z0-9_:|.\-]{1,200}$/.test(msg.cacheScope);
  // 付费预算按标签页记账，两个平台都要：YouTube 字幕同样经页面可伪造的消息进入，换一个 lang 就是新轨道（QA S1）。
  const subtitleSpend = subtitleRequest ? await subtitleSpendFor(sender) : null;
  // 普通整页 / 阅读器 / 划词 / 输入框翻译：带 tabId 的请求另走一套与字幕独立的按标签页预算。
  const pageBudgetApplies = !subtitleRequest && !!sender && !!sender.tab && typeof sender.tab.id === 'number';
  const pageSpend = pageBudgetApplies ? await pageSpendFor(sender) : null;
  const professionalBase = createProfessionalEngine(cfg, {
    target, style, documentContext: msg.documentContext,
    excludeSources: new Set(glossary.map(one => one.source))
  });
  // Protocol integrity owns marker/atom checks. Medical number and terminology
  // checks must see visible text, otherwise f IDs look like numbers and translated
  // link labels look like illegally modified protected atoms.
  const professional = inlineProtocol ? {
    ...professionalBase,
    prompt(texts, userHits) {
      return professionalBase.prompt(texts.map(inlineVisible), userHits);
    },
    fingerprint(text) {
      return professionalBase.fingerprint(inlineVisible(text));
    },
    validate(source, translation) {
      const src = inspectInline(source, source);
      const dst = inspectInline(source, translation);
      return professionalBase.validate(src.ok ? src.text : source, dst.ok ? dst.text : translation);
    }
  } : professionalBase;
  const reviewBudget = { remaining: Math.max(0, Math.min(3, Number(professional.options.maxReviewRequests) || 0)) };
  const rawTexts = Array.isArray(msg.texts) ? msg.texts : [];
  const texts = rawTexts.map((t) => (t == null ? '' : String(t)));
  // 先按整批裁好一份上下文：提示词与缓存身份用同一个对象，
  // 避免同一段落在不同批次里出现“同一个键、不同提示词”。
  const aiContextData = aiContextEnabled && aiContextInput ? aiContextForTexts(aiContextInput, texts) : null;
  const policy = { languageInfo, intensity, aiContext: aiContextData };
  const results = new Array(texts.length).fill(null);
  // 结构化句子对齐（可选）：整页翻译才请求；划词 / 输入框 / 字幕不传，行为与 0.9.0 一致
  const wantAlign = msg.align === true && !noCache && !inlineProtocol;
  const alignments = new Array(texts.length).fill(null);
  const validations = new Array(texts.length).fill(null);
  const inlineErrors = new Array(texts.length).fill(null);
  // 模型回包本身不可用（语言错误 / 空正文 / 失控长文），不是 DOM 注入失败。
  // 这些结果不写缓存，不计 skipped，也不自动重试；用户明确重译时才重新请求。
  const outputErrors = new Array(texts.length).fill(null);

  const active = activeConfig(cfg);
  if (!active.apiKey) {
    return { ok: false, error: '还没有配置 API Key，请先打开「设置」填写。', results };
  }

  // 缓存键带上术语 / 自定义提示词指纹：改了之后旧译文不能再命中。
  // 术语只算这段原文命中的那些（没命中是 'none'）：加一条术语只让含这个词的段落重翻，不是全站缓存失效
  const scope = {
    target,
    style,
    model: active.provider + ':' + active.model,
    // 旧条目没有接口身份，不能推断它来自哪个地址；不复用，也不清空其他缓存。
    endpoint: JSON.stringify([active.engine, active.baseUrl.trim().replace(/\/+$/, '')]),
    host: hostOf(sender),
    // 视频字幕单独隔离：Bilibili 只保留“这是字幕译文”这一层身份（内容键），
    // 平台 / 视频 / cid / 轨道 / 源语言都不进键——页面可以无限轮换这些字段，它们不能当计费身份。
    // YouTube 本次不改契约，仍按 platform|video|track|lang 隔离。
    // 重放同一段字幕（伪造的 cid 轮换、切 P 失败、播放器重拉）不再产生第二次付费请求；
    // 视频身份只用于显示与 source.matches()，不是费用身份。
    subtitle: subtitleRequest
      ? (subtitleScene === 'bilibili' ? 'subtitle-v1:content' : 'subtitle-v1:' + msg.cacheScope)
      : '',
    // 行内协议是独立的 opt-in 身份；普通请求不追加，旧缓存键逐字不变。
    prompt: promptFingerprint(cfg.customPrompt) + (inlineProtocol ? ':inline-' + INLINE_VERSION : ''),
    // 内置语言 / 普通风格不追加这两段：旧普通缓存键逐字不变。
    lang: customLanguageFingerprint(languageInfo),
    styleVersion: styleFingerprint(style, intensity),
    // 同一批共用实际发送的上下文，摘要只算一次。
    ai: aiContextEnabled ? 'ai-v1:on:' + (aiContextData ? aiContextFingerprintData(aiContextData) : 'none') : ''
  };
  const hitPrint = createHitFingerprint(glossary);
  const keys = new Map();


  // 同一批里重复的文本（页面上一排相同的按钮、"Reply"、"Share"）只翻一次、只付一次钱：
  // groups 记 原文 → 它出现的所有位置，只把 groups 的键送去翻，回来按位置回填
  const groups = new Map();
  let cached = 0;
  let firstError = null;
  // 失败原因分类：用于决定响应是否带 rateLimited / errorCode:'rate_limited'。
  // 限流最终失败与非限流失败（含预算耗尽、鉴权、网络、解析失败）分开记，互不伪装。
  let rateLimitedFailure = false;
  let nonRateLimitFailure = false;
  let rateLimitRetryAfterMs = 0;
  function noteFailure(err) {
    if (!err) return;
    if (err.rateLimited === true || Number(err.status) === 429) {
      rateLimitedFailure = true;
      const ms = Number(err.retryAfterMs);
      if (Number.isFinite(ms) && ms > 0) rateLimitRetryAfterMs = Math.max(rateLimitRetryAfterMs, Math.round(ms));
    } else {
      nonRateLimitFailure = true;
    }
  }
  texts.forEach((text, index) => {
    if (!text.trim()) {
      results[index] = '';
      return;
    }
    if (groups.has(text)) {
      groups.get(text).push(index);
      return;
    }
    const source = inlineProtocol ? inspectInline(text, text) : null;
    if (source && !source.ok) {
      inlineErrors[index] = source.reason;
      const inputErr = new ApiError('行内格式输入不完整，已保留原文', 0, source.reason);
      noteFailure(inputErr);
      if (!firstError) firstError = inputErr;
      return;
    }
    if (!keys.has(text)) {
      keys.set(text, cache.makeKey({
        ...scope, glossary: hitPrint(source ? source.text : text), professional: professional.fingerprint(text)
      }, text));
    }
    const key = keys.get(text);
    let hit = noCache ? undefined : cache.get(key);
    let hitAlign = null;
    if (typeof hit === 'string') {
      // 先规范换行，再校验最终要显示的译文。坏缓存和对应的句级对齐一起失效。
      const fixed = normalizeTranslationBreaks(text, hit);
      const checked = inlineProtocol ? inspectInline(text, fixed) : null;
      const cacheSource = source ? source.stripped : text;
      const cacheOutput = checked ? checked.stripped : fixed;
      const cacheGuard = inlineProtocol ? langGuardPair(cacheSource, cacheOutput, source, checked) : { source: cacheSource, output: cacheOutput };
      const invalid = (checked && (!checked.ok || checked.formatMissing)) || leaksWrapper(text, fixed)
        || (isSubstantialSource(cacheSource) && ((!fixed.trim() && !looksNoTranslateVerbatim(cacheSource)) || isRunaway(cacheSource, cacheOutput)));
      if (invalid || looksUntranslatedForTarget(cacheGuard.source, cacheGuard.output, languageInfo.code || target)) {
        if (!invalid) usageStats.languageMismatch();
        cache.remove(key);
        alignCache.delete(key);
        hit = undefined;
      } else if (fixed !== hit) {
        // 换行被改写后译文偏移变了，旧对齐不能再用（下次悬停降级）
        // 隐私保护开启时不把任何译文写进磁盘层（cache.js 的 { noDisk:true } 约定）。
        if (cache.epoch() === cacheEpoch) cache.set(key, fixed, cfg.privacyEnabled === true ? { noDisk: true } : undefined);
        alignCache.delete(key);
        hit = fixed;
      } else if (!inlineProtocol) {
        hitAlign = alignCache.get(key) || null;
      }
    }
    if (hit !== undefined) {
      results[index] = hit;
      alignments[index] = hitAlign;
      // String cache compatibility: deterministic reports can always be recomputed locally.
      validations[index] = professional.validate(text, hit);
      cached += 1;
      usageStats.cacheHit();
    } else {
      groups.set(text, [index]);
    }
  });
  usageStats.cacheMiss(groups.size);
  let todo = Array.from(groups.keys());

  // 这一条的结果定下来了：回填到它出现的所有位置；失败（null）时记下第一个原因
  function fill(text, value, err, parts, validation, inlineError, outputError) {
    groups.get(text).forEach((index) => {
      results[index] = value;
      alignments[index] = parts || null;
      validations[index] = validation || (typeof value === 'string' && value ? professional.validate(text, value) : null);
      inlineErrors[index] = inlineError || null;
      outputErrors[index] = outputError || null;
    });
    if (value === null) {
      noteFailure(err || firstError);
      if (!firstError) firstError = err || new ApiError('翻译失败', 0, '');
    }
  }

  // 同一原文已经有请求在翻（内容脚本等了 190s 超时后重发、几个框架同时翻同一段）：
  // 不再发一次请求，等那边的结果。单条消息在后台没有总时限（排队 + 最多 3 次重试 + 拆批），
  // 以前重发的那次缓存没命中，同一段文字要付两次钱
  const waits = [];
  todo = todo.filter((text) => {
    const running = inflight.get(keys.get(text));
    if (!running) return true;
    waits.push(
      running.then((done) => {
        fill(text, done.value, done.error, done.parts, done.validation, done.inlineError, done.outputError);
      })
    );
    return false;
  });

  // 账本暂不可用时，缓存命中和在途结果仍可复用，但不能发出新的字幕请求。
  const budgetUnavailable = subtitleRequest && !subtitleSpend && todo.length > 0;
  if (budgetUnavailable) {
    const err = new ApiError('暂时无法读取字幕翻译额度，请稍后重试。', 0, '');
    todo.forEach((text) => fill(text, null, err));
    todo = [];
  }
  // 普通整页 / 阅读器预算账本暂不可用时：缓存命中与在途结果仍可复用，但不发新的付费请求。
  const pageBudgetUnavailable = pageBudgetApplies && !pageSpend && todo.length > 0;
  if (pageBudgetUnavailable) {
    const err = budgetLimitError('暂时无法读取本页翻译额度，请稍后重试。', '');
    todo.forEach((text) => fill(text, null, err));
    todo = [];
  }

  // 可选：本地脱敏。映射只活在这个请求里，不落盘、不进缓存、不写日志。
  // 关闭时下面的分支整段跳过，行为与改动前完全一致。
  let privacyRows = null;
  let privacyValues = null;
  if (cfg.privacyEnabled === true && todo.length) {
    // 行内协议文本按可见文字识别，标记原样保留（见 lib/privacy.js 的 inlineSpans）。
    const masked = maskTexts(todo, { ...optionsFromConfig(cfg), inlineMarkers: inlineProtocol });
    privacyRows = new Map();
    privacyValues = masked.values;
    const usable = [];
    masked.rows.forEach((row, i) => {
      const original = todo[i];
      if (!row.ok) {
        // 脱敏失败（例如原文本身就带占位符）：这一段判失败，绝不把原文发出去
        fill(original, null, new ApiError('本地隐私保护无法为这段文字生成占位符，已跳过', 0, row.reason || ''));
        return;
      }
      privacyRows.set(original, { masked: row.masked, tokens: row.tokens });
      usable.push(original);
    });
    todo = usable;
  }

  // 要真正发出去的这些登记成「在途」，结果定下来（成功、空、失败）就交给等着它的请求
  const settles = new Map();
  todo.forEach((text) => {
    const key = keys.get(text);
    let resolve;
    const running = new Promise((r) => {
      resolve = r;
    });
    inflight.set(key, running);
    settles.set(text, (value, error, parts, validation, inlineError, outputError) => {
      if (inflight.get(key) === running) inflight.delete(key);
      resolve({ value, error, parts, validation, inlineError, outputError });
    });
  });
  function settle(text, value, err, parts, validation, inlineError, outputError) {
    fill(text, value, err, parts, validation, inlineError, outputError);
    const done = settles.get(text);
    if (done) {
      settles.delete(text);
      done(value, value === null ? err || firstError : null, parts || null, validation, inlineError, outputError);
    }
  }

  // 按条数 + 字符数切批，避免单次请求过大
  const maxItems = Math.max(1, Number(cfg.batchSize) || 12);
  const maxChars = Math.max(200, Number(cfg.maxCharsPerBatch) || 3000);
  const batches = [];
  let current = [];
  let chars = 0;
  todo.forEach((text) => {
    const len = privacyRows ? privacyRows.get(text).masked.length : text.length;
    if (current.length > 0 && (current.length >= maxItems || chars + len > maxChars)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(text);
    chars += len;
  });
  if (current.length > 0) batches.push(current);

  async function requestReview(source, translation, report, spend) {
    let reviewSource = source;
    let reviewCandidate = translation;
    let masked = null;
    if (cfg.privacyEnabled === true) {
      masked = maskTexts([source, translation], { ...optionsFromConfig(cfg), inlineMarkers: inlineProtocol });
      if (masked.rows.some(row => !row.ok)) throw new Error('review-privacy-mask-failed');
      reviewSource = masked.rows[0].masked;
      reviewCandidate = masked.rows[1].masked;
    }
    const hits = matchGlossary(glossary, [inlineProtocol ? inlineVisible(reviewSource) : reviewSource]);
    // 复核只带语言 / 风格身份，不重复注入 AI 精翻上下文：保持原有复核预算与输入范围。
    // 行内协议仍要保留，否则复核提示词缺少 <fN> 规则，结构化译文会被判损坏。
    const reviewOptions = { languageInfo, intensity, contextInstructions: '', inlineMarked: !!inlineProtocol };
    const meta = {};
    let reserved = null;
    try {
      // 复核也是付费请求：同样先占额度（maxHttpAttempts: 1，所以预留 1 次）。
      if (spend) {
        reserved = spend.reserve(1, reviewSource.length + reviewCandidate.length);
        if (!reserved) throw spend.limitError();
      }
      const raw = await chat({
        ...authGuard(cfg), ...active, temperature: 0, timeoutMs: Number(cfg.timeoutMs) || 60000,
        thinkingMode: cfg.thinkingMode, thinkingExtra: cfg.thinkingExtra, maxHttpAttempts: 1,
        deadline,
        maxTokens: Math.min(8000, 512 + reviewSource.length * 2), meta,
        messages: [
          { role: 'system', content: systemPrompt(target, style, hits, cfg.customPrompt, !!masked, false, hasKeepMarks([reviewSource]), professional.prompt([reviewSource], hits), reviewOptions) +
            '\n【定向质量复核】本轮输入是对象数组，每项含 source（原文）、translation（待复核译文）、risks（本地可疑项代码）。只返回与输入同序的 JSON 字符串数组。逐项对照原文核查数字、单位、引用标记、否定、条件、因果与结论强弱，仅在原文支持时纠正译文；疑点不等于事实，不得添加医学建议。保留所有隐私占位符和引用标记。本次模型复核不是专家审核。' },
          { role: 'user', content: JSON.stringify([{ source: reviewSource, translation: reviewCandidate, risks: report.issues.map(issue => issue.code) }]) }
        ]
      });
      const parsed = parseArray(raw, 1);
      if (!parsed || typeof parsed[0] !== 'string') throw new Error('invalid-review-array');
      let value = parsed[0];
      if (masked) {
        const tokens = [...new Set(masked.rows.flatMap(row => row.tokens))];
        const restored = restoreText(value, tokens, masked.values);
        if (!restored.ok) throw new Error('review-privacy-restore-failed');
        value = restored.text;
      }
      return normalizeTranslationBreaks(source, value);
    } finally {
      if (spend) spend.settle(reserved, meta.http || 0);
      if (meta.http) usageStats.request(meta.http);
      (meta.usages || []).forEach(usage => usageStats.response(usage));
      (meta.finishReasons || []).forEach(reason => usageStats.finish(reason));
    }
  }

  // 字幕预算在 translateBatchWithRetry 里按每次实际发送预留/回填；这里不再按批预扣一次。
  // 超限时整批按失败落地（结果 null），并给内容脚本一个可识别的 errorCode，
  // 让它停掉自动翻译、不再每轮重试。预算不随伪造身份重置，只在时间窗口过去后恢复。
  // 普通整页请求走独立的 pageSpend；两条路径二选一，互不挪用对方额度。
  const spend = subtitleSpend || pageSpend;
  const targetCode = languageInfo.code || target;

  // 单条结果校验（含 RF-07 第 1 步：只有 <fN> 格式出错且全部 <kN> 完整时，本地去掉全部 <fN> 降级为普通译文，0 额外请求）。
  function evaluateBatchItem(text, rawValue, rawParts) {
    let value = rawValue;
    let parts = rawParts || null;
    if (privacyRows) {
      const back = restoreText(String(value == null ? '' : value), privacyRows.get(text).tokens, privacyValues);
      if (!back.ok) {
        // 占位符丢失 / 被改写 / 对不上：这一段判失败，不输出半截译文，也不缓存
        return { ok: false, retryableOutput: false, error: new ApiError('本地隐私保护无法还原这段译文，已跳过', 0, back.reason || '') };
      }
      value = back.text;
      parts = null; // 脱敏还原会改变字符偏移，旧对齐不再可靠
    }
    // 多转义的字面 \n 在写缓存之前就规范化（对照原文的分行，代码 / 路径原样保留）
    const beforeBreaks = value;
    value = normalizeTranslationBreaks(text, value);
    if (value !== beforeBreaks) parts = null;
    const sourceState = inlineProtocol ? inspectInline(text, text) : null;
    const sourceVisible = inlineProtocol ? (sourceState && sourceState.ok ? sourceState.stripped : '') : text;
    const sourceSubstantial = isSubstantialSource(sourceVisible);
    // 空正文 / 失控长文先于行内解析：空回包没有 <fN>，如果先跑 inspectInline
    // 会被误判成 invalid-inline，用户看到的是结构错误而不是模型空回包。
    if (typeof value === 'string' && !value.trim() && sourceSubstantial && !looksNoTranslateVerbatim(sourceVisible)) {
      return { ok: false, retryableOutput: true, error: new ApiError('模型返回空译文，已保留原文', 0, 'empty-output'), outputError: 'empty-output' };
    }
    // 长度守卫两边都按可见正文比：sourceVisible 不含 <kN> 原子，译文也要去掉原子和标记再比，
    // 否则链接 / 引用密集的参考文献条目会被误判成失控长文（或在非实质原文时变成空译文）。
    if (typeof value === 'string' && sourceSubstantial && isRunaway(sourceVisible, inlineProtocol ? inlineOutputStripped(text, value) : value)) {
      return { ok: false, retryableOutput: true, error: new ApiError('模型返回内容异常偏长，已保留原文', 0, 'runaway-output'), outputError: 'runaway-output' };
    }
    let inlineState = inlineProtocol ? inspectInline(text, value) : null;
    if (inlineState && !inlineState.ok && typeof value === 'string') {
      // RF-07 第 1 步：只有 <fN> 格式标记出错、所有 <kN> 都完整时，去掉全部 <fN> 重新校验，
      // 通过且保留实质正文时按普通译文降级显示（formatMissing=true，不写缓存、不增加请求）。
      const strippedF = value.replace(/<\/?f[1-9]\d{0,2}>/g, '');
      if (strippedF !== value && strippedF.trim()) {
        const plainState = inspectInline(text, strippedF);
        if (plainState.ok && (!sourceSubstantial || plainState.stripped.trim())) {
          value = strippedF;
          inlineState = plainState;
        }
      }
    }
    if (inlineState && !inlineState.ok) {
      return { ok: false, retryableOutput: true, error: new ApiError('模型返回的行内格式不完整，已保留原文', 0, inlineState.reason), inlineError: inlineState.reason };
    }
    // 剥离 <fN> 后再复核可见长度，防止带残缺 <fN> 的失控长文绕过检查。
    if (typeof value === 'string' && sourceSubstantial && inlineState && isRunaway(sourceVisible, inlineState.stripped)) {
      return { ok: false, retryableOutput: true, error: new ApiError('模型返回内容异常偏长，已保留原文', 0, 'runaway-output'), outputError: 'runaway-output' };
    }
    // 写入前兜底：残留 JSON 包装 / 字段名 / 提示词原句 → 这一条按失败处理，不插进网页、不进缓存
    if (typeof value === 'string' && leaksWrapper(text, value)) {
      return { ok: false, retryableOutput: true, error: new ApiError('模型返回的译文里混进了 JSON 格式，已丢弃', 0, '') };
    }
    const outputVisible = inlineProtocol && inlineState ? inlineState.stripped : String(value == null ? '' : value);
    const guardPair = inlineProtocol ? langGuardPair(sourceVisible, outputVisible, sourceState, inlineState) : { source: sourceVisible, output: outputVisible };
    // 语言守卫必须在写缓存和交给页面之前执行。旧实现只阻止坏结果进缓存，
    // 仍会把整段英文 / 阿拉伯语当作译文注入，页面看起来就是“漏翻但成功”。
    if (typeof value === 'string' && looksUntranslatedForTarget(guardPair.source, guardPair.output, targetCode)) {
      return { ok: false, retryableOutput: true, langMismatch: true, error: new ApiError('模型返回的目标语言不符，已保留原文', 0, 'wrong-language'), outputError: 'wrong-language' };
    }
    return { ok: true, value, parts, inlineState, sourceState, sourceVisible, outputVisible };
  }

  // RF-07 第 2 步：某一段输出异常且本地降级无效时，仅补译出错的这一段，最多 1 次，计入现有额度与 deadline。
  async function retryFailedItemOnce(text) {
    if (spend && spend.blocked()) return null;
    if (remainingMs(deadline, Date.now()) <= 0) return null;
    const wireOne = privacyRows ? [privacyRows.get(text).masked] : [text];
    try {
      const out = await translateBatchWithRetry(wireOne, target, cfg, style, glossary, !!privacyRows, wantAlign, professional, inlineProtocol, policy, spend, deadline, 1);
      if (!out || !out.texts || out.texts[0] === null) return null;
      return evaluateBatchItem(text, out.texts[0], (out.aligns && out.aligns[0]) || null);
    } catch (err) {
      noteFailure(err);
      return null;
    }
  }

  const runs = batches.map((payload) =>
    (async () => {
      await acquire();
      try {
        // 发出去的是脱敏后的文本；映射只在本地
        const wire = privacyRows ? payload.map((text) => privacyRows.get(text).masked) : payload;
        const out = await translateBatchWithRetry(wire, target, cfg, style, glossary, !!privacyRows, wantAlign, professional, inlineProtocol, policy, spend, deadline);
        if (!out || !out.texts) throw new ApiError('模型返回无法解析', 0, '');
        let consecutiveRetryFails = 0;
        for (let k = 0; k < payload.length; k += 1) {
          const text = payload[k];
          if (out.texts[k] === null) {
            // 拆批时一半失败：这一条按失败处理，另一半已经成功的照常写缓存
            settle(text, null, (out.errors && out.errors[k]) || new ApiError('其中一部分译文失败，稍后重试', 0, ''));
            continue;
          }
          let checked = evaluateBatchItem(text, out.texts[k], (out.aligns && out.aligns[k]) || null);
          if (!checked.ok && checked.retryableOutput && consecutiveRetryFails < 2) {
            const retried = await retryFailedItemOnce(text);
            if (retried && retried.ok) {
              checked = retried;
              consecutiveRetryFails = 0;
            } else {
              if (retried) checked = retried;
              consecutiveRetryFails += 1;
            }
          }
          if (!checked.ok) {
            if (checked.langMismatch) usageStats.languageMismatch();
            settle(text, null, checked.error, null, null, checked.inlineError || null, checked.outputError || null);
            continue;
          }
          let value = checked.value;
          let parts = checked.parts;
          let inlineState = checked.inlineState;
          const sourceState = checked.sourceState;
          const sourceVisible = checked.sourceVisible;
          const outputVisible = checked.outputVisible;
          let result = '';
          let validation = null;
          if (typeof value === 'string' && value.trim() && !isRunaway(sourceVisible, outputVisible)) {
            validation = professional.validate(text, value);
            const reviewed = await reviewHighRisk({
              engine: professional, source: text, translation: value, report: validation, budget: reviewBudget,
              review: (sourceText, candidateText, report) => requestReview(sourceText, candidateText, report, spend),
              accept: candidate => {
                let candidateState = null;
                if (inlineProtocol) {
                  candidateState = inspectInline(text, candidate);
                  if (!candidateState.ok || candidateState.formatMissing) return false;
                }
                const candidateVisible = inlineProtocol && candidateState ? candidateState.stripped : candidate;
                const candGuard = inlineProtocol ? langGuardPair(sourceVisible, candidateVisible, sourceState, candidateState) : { source: sourceVisible, output: candidateVisible };
                return !leaksWrapper(text, candidate) && !isRunaway(sourceVisible, candidateVisible) && !looksUntranslatedForTarget(candGuard.source, candGuard.output, targetCode);
              }
            });
            value = reviewed.translation;
            validation = reviewed.report;
            if (reviewed.changed) parts = null; // A new translation invalidates the old model offsets.
            if (inlineProtocol) inlineState = inspectInline(text, value);
            const finalVisible = inlineProtocol && inlineState ? inlineState.stripped : value;
            const finalGuard = inlineProtocol ? langGuardPair(sourceVisible, finalVisible, sourceState, inlineState) : { source: sourceVisible, output: finalVisible };
            // 复核模型也可能把语言改回原文；同样在写页面 / 缓存前拒绝。
            if (looksUntranslatedForTarget(finalGuard.source, finalGuard.output, targetCode)) {
              usageStats.languageMismatch();
              settle(text, null, new ApiError('模型返回的目标语言不符，已保留原文', 0, 'wrong-language'), null, null, null, 'wrong-language');
              continue;
            }
            result = value;
            // inline 格式缺失（全部 <fN> 被安全省略或经本地降级去掉）时显示译文但不写缓存。
            if (!noCache && cache.epoch() === cacheEpoch && !(inlineState && inlineState.formatMissing)) {
              // 隐私保护期间不把译文写进磁盘层（与 cache.js 约定的 { noDisk:true }）。
              cache.set(keys.get(text), value, (cfg.privacyEnabled === true || !!privacyRows) ? { noDisk: true } : undefined);
              if (wantAlign) rememberAlign(keys.get(text), parts);
            }
          } else {
            parts = null;
          }
          // 否则：模型返回空（"EN"/"×" 这类不需要翻的），或译文长得离谱（见 isRunaway）：给 ''，
          // 和失败的 null 区分开，内容脚本据此记为"与原文相同"而不是失败。不进缓存，免得一次抽风永久生效。
          settle(text, result, null, parts, validation);
        }
      } catch (err) {
        noteFailure(err);
        if (!firstError) firstError = err;
      } finally {
        release();
        // 这一批没定下来的（整批失败）也要通知等着的请求，不能让它们一直挂着
        payload.forEach((text) => {
          if (settles.has(text)) settle(text, null);
        });
      }
    })()
  );

  await Promise.all(runs.concat(waits));

  // 预算是否用完：由预支器自己记（一次请求里可能有多批、也可能在复核时才撞到上限）。
  const budgetBlocked = !!(subtitleSpend && subtitleSpend.blocked());
  const pageBudgetBlocked = !!(pageSpend && pageSpend.blocked());
  const budgetErrorCode = budgetBlocked
    ? 'subtitle_budget'
    : budgetUnavailable
      ? 'subtitle_budget_unavailable'
      : (pageBudgetBlocked || pageBudgetUnavailable)
        ? 'budget_exhausted'
        : '';
  // 响应里的限流字段：至少有一个请求在重试耗尽 / 截止后仍因 429 失败。
  const rateLimited = rateLimitedFailure;
  const retryAfterMs = rateLimited
    ? Math.max(1000, Math.min(rateLimitRetryAfterMs || 1000, Math.max(1000, Number(RETRY_POLICY.retryAfterCapMs) || 30000)))
    : 0;
  // 错误码优先级：鉴权暂停 > 预算（沿用原有字幕预算优先） > 仅限流失败时的 rate_limited。
  const errorCode = authErrorCode(firstError) || budgetErrorCode ||
    (rateLimited && !nonRateLimitFailure ? 'rate_limited' : '');
  const budgetFields = pageBudgetBlocked
    ? { budgetScope: pageSpend.scope() || 'page', budgetRetryAfterMs: pageSpend.retryAfterMs() || 0 }
    : {};
  const reliabilityFields = {
    ...(rateLimited ? { rateLimited: true, retryAfterMs } : {}),
    ...budgetFields
  };
  if (pageBudgetBlocked && errorCode === 'budget_exhausted') {
    const budgetErr = pageSpend.limitError();
    if (!firstError || firstError.code !== 'budget_exhausted') firstError = budgetErr;
  }

  const failed = results.filter((r) => r === null).length;
  // 只报告上下文模式 / 字符数 / 条数，绝不回传上下文正文、页面标题或正文。
  const contextReport = contextOmitted
    ? { mode: 'ai', omitted: contextOmitted, chars: 0, items: { title: 0, headings: 0, abbreviations: 0, adjacent: 0 } }
    : aiContextEnabled
      ? (aiContextData && Object.keys(aiContextData).length
        ? aiContextStats(aiContextData, texts, { prepared: true })
        : { mode: 'ai', omitted: 'no-context', chars: 0, items: { title: 0, headings: 0, abbreviations: 0, adjacent: 0 } })
      : { mode: 'off', omitted: '', chars: 0, items: { title: 0, headings: 0, abbreviations: 0, adjacent: 0 } };
  if (results.length && failed === results.length) {
    return { ok: false, error: describeError(firstError), credentialRevision: cfg.credentialRevision, errorCode, ...reliabilityFields, results, alignments, validations, inlineErrors, outputErrors, context: contextReport };
  }

  return {
    ok: true,
    credentialRevision: cfg.credentialRevision, errorCode,
    ...reliabilityFields,
    results,
    alignments,
    validations,
    inlineErrors,
    outputErrors,
    failed,
    cached,
    context: contextReport,
    error: firstError ? describeError(firstError) : ''
  };
}

async function handleTest(msg, sender) {
  if (!trustedPage(sender)) return { ok: false, error: '测试连接仅限扩展设置页' };
  const cfg = await getConfig();
  const active = activeConfig(cfg);
  if (!active.apiKey) return { ok: false, error: '还没有填写 API Key' };
  const started = Date.now();
  const meta = {};
  const guard = authGuard(cfg, { allowPaused: true });
  try {
    const raw = await chat({
      ...guard,
      engine: active.engine,
      baseUrl: active.baseUrl,
      apiKey: active.apiKey,
      model: active.model,
      temperature: 0,
      maxTokens: 256,
      timeoutMs: Math.min(30000, Number(cfg.timeoutMs) || 30000),
      thinkingMode: cfg.thinkingMode,
      thinkingExtra: cfg.thinkingExtra,
      meta,
      messages: [
        { role: 'system', content: '你是一个翻译引擎。只输出 JSON 字符串数组，不要任何解释。' },
        { role: 'user', content: JSON.stringify(['Hello, world.', 'This is a connection test.']) }
      ]
    });
    const parsed = parseArray(raw, 2);
    await guard.resume();
    return {
      ok: true,
      ms: Date.now() - started,
      engine: active.engine,
      model: active.model,
      reasoning: !!meta.reasoning,
      sample: parsed ? parsed.join(' / ') : String(raw).slice(0, 120)
    };
  } catch (err) {
    return { ok: false, error: describeError(err), ms: Date.now() - started };
  }
}

// ---------------- 保命注入 ----------------
// 页面在安装扩展之前就打开、或注入失败时，主动补注入一次再重试
async function ensureInjected(tabId, frameId = 0) {
  if (!tabId) return false;
  // Declarative exclusions do not cover scripting. Pin the checked document
  // so navigation cannot change the destination between checking and injection.
  let target;
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [frameId] },
      func: () => {
        const u = new URL(location.href);
        return /^(https?:|file:)$/.test(u.protocol) &&
          u.hostname !== 'accounts.google.com' &&
          u.hostname !== 'chromewebstore.google.com' &&
          u.hostname !== 'microsoftedge.microsoft.com' &&
          !(u.hostname === 'chrome.google.com' && u.pathname.startsWith('/webstore/'));
      }
    });
    if (!frame?.result || !frame.documentId) return false;
    target = { tabId, documentIds: [frame.documentId] };
  } catch { return false; }
  try {
    await chrome.scripting.insertCSS({
      target,
      files: ['content/styles/inject.css']
    });
  } catch (err) {
    /* 样式重复插入会报错，忽略 */
  }
  try {
    await chrome.scripting.executeScript({
      target,
      // 顺序必须和 manifest.json 的 content_scripts 一致：units.js 是 dom.js 的依赖，
      // input.js 提供输入框翻译。漏掉它们时内容脚本仍能跑，但 hover / 输入框会报 undefined。
      files: [
        'content/core.js',
        'lib/inline-protocol.js',
        'content/units.js',
        'content/direction.js',
        'content/dom.js',
        'content/shadow.js',
        'content/adapters/bilibili-comments.js',
        'content/appearance.js',
        'content/main.js',
        'content/selection.js',
        'content/input.js',
        'content/hover.js',
        'content/pip.js',
        'content/dock.js'
      ]
    });
    return true;
  } catch (err) {
    return false;
  }
}

// frameId 默认 0（主框架）：iframe 里也有内容脚本，广播式发消息会被 iframe 抢先应答
async function sendOrInject(tabId, msg, frameId) {
  const options = { frameId: frameId == null ? 0 : frameId };
  try {
    return await chrome.tabs.sendMessage(tabId, msg, options);
  } catch (err) {
    const ok = await ensureInjected(tabId, options.frameId);
    if (!ok) throw err;
    return chrome.tabs.sendMessage(tabId, msg, options);
  }
}

// 这个页面要用的外观：按发消息的页面网址算好再给内容脚本（站点规则、夜间名单、强调色、清洗过的自定义 CSS），
// 逻辑都在可测的 lib/ 里，内容脚本只管照着写到 <html> 上
function pageAppearance(cfg, sender) {
  const url = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch (err) {
    host = '';
  }
  return {
    accent: isDefaultAccent(cfg.accentColor) ? '' : accentHex(cfg.accentColor),
    customCss: sanitizeTranslationCss(cfg.customCss).css,
    typo: typographyVars(cfg),
    site: url ? resolveSiteRule(url, cfg.siteRules) : null,
    night: !!cfg.nightMode && hostListed(host, cfg.nightSites),
    provider: providerLabel(cfg)
  };
}

// 悬浮入口上显示「在用谁」：服务商名 + 模型（和弹窗状态卡底部一致）
function providerLabel(cfg) {
  const id = cfg.currentProvider || 'deepseek';
  const custom = (cfg.customProviders || []).find((one) => one.id === id);
  const tpl = providerById(id);
  const name = (custom && custom.name) || (tpl && tpl.name) || id;
  const model = ((cfg.providerConfig || {})[id] || {}).model || '';
  return model ? name + ' · ' + model : name;
}

// 字幕 CDN 取文本：只允许内容脚本在 B 站视频页发起，且 URL 必须在官方白名单内。
// 不带 Cookie、限制体积、最终地址仍要过白名单；这是取字幕原文，不是翻译请求。
async function handleSubtitleFetch(msg, sender) {
  const url = String((msg && msg.url) || '');
  const pageUrl = String((sender && (sender.url || (sender.tab && sender.tab.url))) || '');
  if (url.length > 2048 || !isTrustedBilibiliSubtitleUrl(url)) return { ok: false, error: 'bad_url' };
  if (!isBilibiliVideoPage(pageUrl)) return { ok: false, error: 'bad_origin' };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 15000) : null;
  try {
    const res = await fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      // 签名地址可能 302 到边缘节点（V14）：跟随后仍按最终 URL 校验白名单，跨出白名单就拒绝
      redirect: 'follow',
      signal: controller ? controller.signal : undefined
    });
    if (!res || !res.ok) return { ok: false, error: 'http' };
    if (!isTrustedBilibiliSubtitleUrl(res.url || url)) return { ok: false, error: 'bad_redirect' };
    const len = Number((res.headers && res.headers.get && res.headers.get('content-length')) || 0);
    if (len > SUBTITLE_FETCH_MAX_BYTES) return { ok: false, error: 'too_large' };
    const type = String((res.headers && res.headers.get && res.headers.get('content-type')) || '');
    if (type && !/json|text\/|octet-stream/i.test(type)) return { ok: false, error: 'bad_type' };
    // 没有 content-length 时边读边数，超限立刻停（V13）
    const capped = await readTextCapped(res, SUBTITLE_FETCH_MAX_BYTES);
    if (!capped.ok) return capped;
    if (!capped.text) return { ok: false, error: 'empty' };
    return { ok: true, text: capped.text };
  } catch (err) {
    return { ok: false, error: 'fetch_failed' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// ---------------- OCR（接口骨架，界面未开放，见 docs/OCR-INTERFACE.md） ----------------
// 所有 chrome 能力都在调用时才取：未授予 nativeMessaging 时 connectNative 不存在，按「需要授权」处理。
const ocrService = createOcrService({
  sources: [createNativeOcrSource({
    connect: () => (chrome.runtime.connectNative ? chrome.runtime.connectNative(OCR_NATIVE_HOST) : null),
    lastError: () => (chrome.runtime.lastError && chrome.runtime.lastError.message) || '',
    hasPermission: () => (chrome.permissions && chrome.permissions.contains
      ? chrome.permissions.contains({ permissions: ['nativeMessaging'] })
      : Promise.resolve(false)),
    clientVersion: (chrome.runtime.getManifest && chrome.runtime.getManifest().version) || ''
  })],
  getChoice: async () => systemOcrPreviewChoice((await getConfig()).ocrEngine)
});
if (chrome.permissions && chrome.permissions.onAdded) {
  chrome.permissions.onAdded.addListener(() => ocrService.invalidate());
  chrome.permissions.onRemoved.addListener(() => { ocrService.dispose(); });
}

function ocrFailure(err) {
  if (err instanceof OcrError) return { ok: false, errorCode: err.code, error: err.message };
  return { ok: false, errorCode: 'error', error: describeError(err) };
}

async function handleOcr(msg) {
  try {
    if (msg.type === 'ocr:status') return { ok: true, ocr: await ocrService.status({ refresh: msg.refresh === true }) };
    if (msg.type === 'ocr:cancel') return { ok: true, cancelled: ocrService.cancel(msg.jobId) };
    const result = await ocrService.recognize({ image: msg.image, languages: msg.languages, jobId: msg.jobId, device: msg.device });
    return { ok: true, result };
  } catch (err) {
    return ocrFailure(err);
  }
}

// ---------------- 消息路由 ----------------
function trustedPage(sender) {
  return !!(sender && sender.id === chrome.runtime.id && typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL('')));
}
async function trustedConfig(msg, sender) {
  if (!trustedPage(sender)) return { ok: false, error: '此操作仅限扩展设置页' };
  if (msg.type === 'config:recoveryInfo') return { ok: true, recovery: await configStore().recoveryInfo() };
  if (msg.type === 'config:restoreMigration') return { ok: true, config: await configStore().restoreMigration() };
  return { ok: true, config: msg.type === 'config:save' ? await saveConfig(msg.patch) : await getConfig() };
}

function subtitleLayoutKey(sender) {
  const url = new URL(sender.url || 'about:blank');
  if (!['https:', 'http:'].includes(url.protocol) || ![
    'www.youtube.com', 'm.youtube.com', 'www.youtube-nocookie.com', 'www.bilibili.com'
  ].includes(url.hostname)) return '';
  return 'subtitle-layout:' + url.hostname;
}

function validSubtitleLayout(value) {
  return value && ['x', 'bottom', 'width', 'size'].every((key) => Number.isFinite(value[key])) &&
    value.x >= 0 && value.x <= 100 && value.bottom >= 0 && value.bottom <= 100 &&
    value.width >= 35 && value.width <= 96 && value.size >= 12 && value.size <= 52;
}

const ROUTES = {
  'config:trustedGet': trustedConfig,
  'config:save': trustedConfig,
  'config:recoveryInfo': trustedConfig,
  'config:restoreMigration': trustedConfig,
  translate: handleTranslate,
  'subtitle:layout:get': async (_msg, sender) => {
    const key = subtitleLayoutKey(sender);
    if (!key || sender.tab?.id == null) return { ok: false };
    const value = (await chrome.storage.local.get(key))[key];
    return { ok: true, layout: validSubtitleLayout(value) ? value : null };
  },
  'subtitle:layout:set': async (msg, sender) => {
    const key = subtitleLayoutKey(sender);
    if (!key || sender.tab?.id == null) return { ok: false };
    const layout = msg.layout;
    if (layout === null) await chrome.storage.local.remove(key);
    else {
      if (!validSubtitleLayout(layout)) return { ok: false };
      const { x, bottom, width, size } = layout;
      await chrome.storage.local.set({ [key]: { x, bottom, width, size } });
    }
    return { ok: true };
  },
  'subtitle:fetch': handleSubtitleFetch,
  test: handleTest,
  'ocr:status': handleOcr,
  'ocr:recognize': handleOcr,
  'ocr:cancel': handleOcr,
  ensure: async (msg) => {
    const ok = await ensureInjected(msg.tabId);
    return { ok: ok };
  },
  'frames:get': async (_msg, sender) => {
    const tabId = sender.tab?.id;
    if (tabId == null || !(sender.frameId > 0) || !/^https?:\/\//i.test(sender.url || '')) return { ok: false };
    const cfg = await getConfig();
    const patterns = resolveSiteRule(sender.tab.url || '', cfg.siteRules)?.frameMatches || [];
    if (!patterns.some((pattern) => matchesUrl(pattern, sender.url))) {
      // Only this publisher's documents can enter an allowed path via SPA navigation.
      const configured = patterns.some((pattern) => matchesUrl(pattern.split('/')[0], sender.url));
      return { ok: true, configured };
    }
    const state = await chrome.tabs.sendMessage(tabId, { type: 'dt:frameSnapshot' }, { frameId: 0 }).catch(() => null);
    return { ok: true, configured: true, state };
  },
  'frames:changed': async (_msg, sender) => {
    if (sender.tab?.id == null || sender.frameId !== 0) return { ok: false };
    await chrome.tabs.sendMessage(sender.tab.id, { type: 'dt:framesChanged' }).catch(() => {});
    return { ok: true };
  },
  // 只给内容脚本用：去掉 API Key，换成 hasKey。
  // 内容脚本跑在网页的渲染进程里，渲染进程一旦被攻破，它手里的东西都可能被读走。
  'config:get': async (msg, sender) => {
    const cfg = await getConfig();
    const safe = publicConfig(cfg);
    const fingerprint = await configFingerprint(safe);
    return {
      ok: true,
      fingerprint,
      config: {
        ...safe,
        // 内容脚本不能 import：目标语言的安全展示 / 检测元数据随配置下发；
        // 内部 id 与 BCP 47 code 分开，方向 / 字体只拿 code。
        activeLanguage: languageInfoFor(cfg.targetLang, cfg.customLanguages),
        languages: languageOptions(cfg.customLanguages),
        page: pageAppearance(cfg, sender),
        providers: providerChoices(cfg),
        hotkeyLabel: hotkeyLabel(cfg.hotkey)
      }
    };
  },
  // 内容脚本里的悬浮入口切服务商：只允许切到「已配置 Key」的槽位
  'provider:set': async (msg) => {
    const id = String((msg && msg.provider) || '');
    if (!id) return { ok: false, error: 'bad_provider' };
    const cfg = await getConfig();
    const hit = providerChoices(cfg).filter((p) => p.id === id)[0];
    if (!hit) return { ok: false, error: 'bad_provider' };
    if (!hit.hasKey) return { ok: false, error: 'no_key', name: hit.name };
    if (hit.current) return { ok: true, provider: id, name: hit.name };
    await saveConfig({ currentProvider: id });
    return { ok: true, provider: id, name: hit.name };
  },
  // 网页里的悬浮入口切显示方式：和弹窗一样记进配置（只接受两个取值，其它配置项内容脚本改不了）
  'mode:set': async (msg) => {
    if (msg.mode !== 'dual' && msg.mode !== 'translation') return { ok: false };
    await saveConfig({ mode: msg.mode });
    return { ok: true };
  },
  // 网页里的悬浮入口拖拽后上报位置：只接受 {x,y} 或 null（恢复默认），内容脚本改不了其它配置项
  'dock:pos': async (msg) => {
    const pos = msg.pos === undefined ? null : msg.pos;
    if (pos !== null && (typeof pos !== 'object' || typeof pos.x !== 'number' || typeof pos.y !== 'number' || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))) {
      return { ok: false, error: 'bad_value' };
    }
    await saveConfig({ dockPos: pos === null ? null : { x: Math.round(pos.x), y: Math.round(pos.y) } });
    return { ok: true };
  },  // 内容脚本不能直接写配置（完整配置含 Key）：只允许改这一个布尔开关
  'hover:set': async (msg) => {
    if (typeof msg.value !== 'boolean') return { ok: false, error: 'bad_value' };
    const cfg = await getConfig();
    if ((cfg.hoverCompare !== false) === msg.value) return { ok: true, value: msg.value };
    await saveConfig({ hoverCompare: msg.value });
    return { ok: true, value: msg.value };
  },
  // 划词气泡「加入术语表」：内容脚本不能写配置，只能经这里加一条。
  // 只接受两个不超过 200 字的字符串；同名原文已有不同译法时先回 conflict，用户确认后带 overwrite 再来一次。
  // 清洗 / 去重 / 限条数都在 upsertGlossaryEntry 里做（和设置页导入、mergeConfig 同一套）。
  'glossary:add': async (msg) => {
    const one = msg || {};
    if (typeof one.source !== 'string' || typeof one.target !== 'string') return { ok: false, error: 'bad_value' };
    if (one.source.length > 200 || one.target.length > 200) return { ok: false, error: 'too_long' };
    let res;
    await saveConfig((cfg) => {
      res = upsertGlossaryEntry(
        cfg.glossary,
        { source: one.source, target: one.target },
        { overwrite: one.overwrite === true }
      );
      return res.action === 'added' || res.action === 'updated' ? { glossary: res.list } : null;
    });
    if (res.action === 'invalid') return { ok: false, error: 'bad_value' };
    if (res.action === 'full') return { ok: false, error: 'full', max: GLOSSARY_MAX };
    if (res.action === 'conflict') return { ok: true, action: 'conflict', current: res.current };
    if (res.action === 'same') return { ok: true, action: 'same' };
    return { ok: true, action: res.action };
  },
  // 开发调试用的用量统计（设置页打开「输出调试日志」后才返回）
  'usage:stats': async () => {
    const cfg = await getConfig();
    if (!cfg.debug) return { ok: false, error: '需要先在设置页打开「输出调试日志」' };
    return { ok: true, stats: usageStats.snapshot() };
  },
  'usage:reset': async () => {
    const cfg = await getConfig();
    if (!cfg.debug) return { ok: false, error: '需要先在设置页打开「输出调试日志」' };
    usageStats.reset();
    return { ok: true };
  },
  // 设置页的缓存统计：估算值（LRU 预算用）+ 浏览器实际记的占用
  'cache:stats': async () => {
    await cache.ready;
    return { ok: true, stats: cache.stats(), bytesInUse: await cache.bytesInUse() };
  },
  // 标签页级"翻译中"记忆：返回/刷新后自动恢复翻译（同一站点才恢复）
  'resume:set': async (msg, sender) => {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (tabId == null) return { ok: false };
    const host = resumeHost(sender.tab);
    try {
      await chrome.storage.session.set({ ['resume:' + tabId]: { value: !!msg.value, host: host } });
    } catch (err) {
      /* 会话存储不可用就算了 */
    }
    return { ok: true };
  },
  'resume:get': async (msg, sender) => {
    const tabId = sender && sender.tab ? sender.tab.id : null;
    if (tabId == null) return { ok: true, value: false };
    const host = resumeHost(sender.tab);
    try {
      const got = await chrome.storage.session.get('resume:' + tabId);
      const hit = got['resume:' + tabId];
      if (!hit || !hit.value) return { ok: true, value: false };
      // 只在本标签页还是同一个站点时才自动恢复，避免跳到别的网站也自动翻
      return { ok: true, value: !hit.host || hit.host === host };
    } catch (err) {
      return { ok: true, value: false };
    }
  },
  'cache:clear': async () => {
    await cache.clear();
    alignCache.clear();
    return { ok: true };
  }
};

// 只给扩展自己的页面（设置页 / 弹窗）用的路由：内容脚本跑在网页进程里，
// 不能清空所有站点共用的缓存、重置统计或往任意标签页注入（QA F11）。
// OCR 会唤起本机程序并传输页面图像，同样只给扩展页面（阅读器 / 设置页）。
const TRUSTED_ONLY = new Set(['cache:clear', 'cache:stats', 'usage:reset', 'ensure', 'ocr:status', 'ocr:recognize', 'ocr:cancel']);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const route = msg && msg.type ? ROUTES[msg.type] : null;
  if (!route) {
    sendResponse({ ok: false, error: '未知指令：' + (msg && msg.type) });
    return false;
  }
  if (TRUSTED_ONLY.has(msg.type) && !trustedPage(sender)) {
    sendResponse({ ok: false, error: '此操作仅限扩展页面' });
    return false;
  }
  Promise.resolve()
    .then(() => route(msg, sender))
    .then((result) => sendResponse(result))
    .catch((err) => sendResponse({ ok: false, error: describeError(err), errorCode: authErrorCode(err) }));
  return true; // 异步应答
});

// 快捷键：Alt+A
// 注意：Chrome 只在没有别的扩展占用时才把 manifest 里的 Alt+A 分配给我们
// （沉浸式翻译等默认也是 Alt+A），没分配到时这里永远不会触发。
// 实际绑定结果用 chrome.commands.getAll() 查，弹窗和设置页会显示。
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-translate') return;
  try {
    // Chrome 会把当前标签页传进来；service worker 没有"当前窗口"，查 currentWindow 不可靠
    let target = tab;
    if (!target || target.id == null) {
      [target] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    }
    if (target && target.id != null) {
      // source 让内容脚本和页面内快捷键去重（两边都触发时会"开了又关"）
      await sendOrInject(target.id, { type: 'dt:toggle', source: 'command' });
    }
  } catch (err) {
    /* 页面不支持时静默 */
  }
});

// 标签页关闭后清掉记忆
chrome.tabs.onRemoved.addListener((tabId) => {
  subtitleBudgets.delete(tabId);
  subtitleBudgetSavedAt.delete(tabId);
  subtitleBudgetWrites.delete(tabId);
  pageBudgets.delete(tabId);
  pageBudgetSavedAt.delete(tabId);
  pageBudgetWrites.delete(tabId);
  if (pageBudgetTimers.has(tabId)) {
    clearTimeout(pageBudgetTimers.get(tabId));
    pageBudgetTimers.delete(tabId);
  }
  try {
    chrome.storage.session.remove(['resume:' + tabId, SUBTITLE_BUDGET_MARK + tabId, PAGE_BUDGET_MARK + tabId]).catch(() => {});
  } catch (err) {
    /* 忽略 */
  }
});

// 会话 Key 在 session；设备 Key 在扩展源 IndexedDB。local 仅保留非秘密配置和迁移标记。
// 收紧成只有扩展自己的页面 / service worker 可读。浏览器不支持对 local 设置时静默跳过：
// 我们自己的代码本来也不再把 Key 发给内容脚本（见 config:get）。
function restrictStorage() {
  try {
    for (const area of [chrome.storage.local, chrome.storage.session]) {
      const p = area && area.setAccessLevel ? area.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }) : null;
      if (p && p.catch) p.catch(() => {});
    }
  } catch (err) {
    /* 不支持 */
  }
}
restrictStorage();
chrome.runtime.onStartup.addListener(restrictStorage);

// ---------------- 划词：右键菜单（A 方案） ----------------
const SELECTION_MENU_ID = 'rimefox-translate-selection';

const INPUT_MENU_ID = 'rimefox-translate-input';

function sendToFrame(tab, frameId, payload) {
  // info.frameId 让请求只发给点中的那个 iframe
  const options = frameId != null ? { frameId } : {};
  chrome.tabs.sendMessage(tab.id, payload, options).catch(() => {
    // 页面在安装扩展之前就打开了：补注入后再试一次
    ensureInjected(tab.id, frameId ?? 0)
      .then((ok) => ok && chrome.tabs.sendMessage(tab.id, payload, options))
      .catch(() => {});
  });
}

// 菜单是否显示跟随设置：划词总开关或「右键菜单」关掉时连输入框那条一起重建
function syncSelectionMenu() {
  getConfig()
    .then((cfg) => {
      chrome.contextMenus.removeAll(() => {
        void chrome.runtime.lastError;
        // 输入框翻译不单独设开关：只有用户点了菜单才触发，留着不碍事
        chrome.contextMenus.create(
          {
            id: INPUT_MENU_ID,
            title: '凛狐：翻译输入框内容',
            contexts: ['editable']
          },
          () => void chrome.runtime.lastError
        );
        if (cfg.selectionTranslate === false || cfg.selectionMenu === false) return;
        chrome.contextMenus.create(
          {
            id: SELECTION_MENU_ID,
            title: '凛狐：翻译所选文字',
            contexts: ['selection']
          },
          () => void chrome.runtime.lastError
        );
      });
    })
    .catch(() => {});
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id == null) return;
  if (info.menuItemId === SELECTION_MENU_ID) {
    sendToFrame(tab, info.frameId, { type: 'dt:translateSelection', text: info.selectionText || '' });
    return;
  }
  if (info.menuItemId === INPUT_MENU_ID) {
    sendToFrame(tab, info.frameId, { type: 'dt:translateInput' });
  }
});

chrome.runtime.onStartup.addListener(syncSelectionMenu);

const configBroadcast = createConfigBroadcaster({
  read: async () => publicConfig(await getConfig()),
  tabs: () => chrome.tabs.query({}),
  send: (id, payload) => chrome.tabs.sendMessage(id, payload)
});
chrome.storage.onChanged.addListener((changes, area) => {
  if ((area === 'local' && (changes.config || changes[LOCAL_SECRETS])) || (area === 'session' && changes[SESSION_SECRETS])) {
    syncSelectionMenu();
    configBroadcast.schedule();
  }
});

// 首次安装：打开欢迎页 / 新手引导。更新扩展、浏览器重启都不打开。
// welcomeOpened 防止同一次 worker 生命周期里重复打开（onInstalled 本身只触发一次）。
let welcomeOpened = false;
chrome.runtime.onInstalled.addListener((details) => {
  syncSelectionMenu();
  if (!shouldOpenWelcome(details) || welcomeOpened) return;
  welcomeOpened = true;
  openWelcomePage().catch(() => {
    // 打开失败时不影响安装完成；用户仍可从设置页 / 弹窗手动打开使用指南
  });
});
