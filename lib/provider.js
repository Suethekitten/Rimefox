// 翻译接口门面：按 engine 分发到具体协议实现（OpenAI 兼容 / Anthropic / Gemini）。
// 对调用方保持旧签名：chat({ baseUrl, apiKey, model, messages, ... })，
// 不传 engine 时等价于以前的行为（OpenAI 兼容）。
import { ApiError } from './engines/errors.js';
import * as openai from './engines/openai.js';
import * as anthropic from './engines/anthropic.js';
import * as gemini from './engines/gemini.js';
import { findProviderByBaseUrl } from './providers.js';
import { parseRetryAfter, RETRY_POLICY } from './retry.js';

export { ApiError };

const ENGINES = { openai, anthropic, gemini };

export const ENGINE_IDS = Object.keys(ENGINES);

export function engineOf(engineId) {
  return ENGINES[engineId] || ENGINES.openai;
}

// 设置页用：列出所有引擎及其默认值
export function engineList() {
  return ENGINE_IDS.map((key) => ({
    id: ENGINES[key].id,
    label: ENGINES[key].label,
    defaults: ENGINES[key].defaults
  }));
}

// 单个请求的总上限（保活不断但一直不出结果时兜底）
const TOTAL_CAP_MS = 180000;

// 一次 chat 调用的默认绝对截止预算。必须小于主翻译客户端 DT.send 的 190s 超时，
// 给回包、解析与释放并发名额留出余量；后台 handleTranslate 会把同一条消息的
// 排队 / 重试 / 思考回退 / 严格复核都算进同一个绝对 deadline。
export const CHAT_DEADLINE_MS = 180000;

function deadlineError() {
  const err = new ApiError('请求超过截止时间，已停止重试', 0, '');
  err.code = 'deadline_exceeded';
  err.retryable = false;
  return err;
}

function headerOf(res, name) {
  try {
    if (res && res.headers && typeof res.headers.get === 'function') return res.headers.get(name);
    if (res && res.headers) return res.headers[name] !== undefined ? res.headers[name] : res.headers[String(name).toLowerCase()];
  } catch (err) {
    /* 假响应可能没有 headers */
  }
  return null;
}

// custom 模式下用户填的 JSON；写错了就当没填，不要让整页翻译挂掉
function parseThinkingExtra(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (err) {
    return {};
  }
}

// 输出被 token 上限截断：各家叫法不同（OpenAI length / Anthropic max_tokens / Gemini MAX_TOKENS）
export function isLengthStop(finishReason) {
  return /^(length|max_tokens)$/i.test(String(finishReason || ''));
}

// content 为空时的错误：带上 finish_reason、长度和思考过程（上层从思考过程里找答案兜底）。
// 以前只给 raw JSON 的前 300 字，看不出是预算用完还是模型把答案写进了思考里
export function emptyContentError(parsed, status) {
  const finishReason = (parsed && parsed.finishReason) || '';
  const reasoningText = (parsed && parsed.reasoningText) || '';
  const err = new ApiError(
    '模型没有输出译文（finish_reason=' + (finishReason || '未知') + '，content 0 字' +
      (reasoningText ? '，思考内容 ' + reasoningText.length + ' 字' : '') + '）',
    status,
    ''
  );
  err.code = 'empty_content';
  err.finishReason = finishReason;
  err.reasoningText = reasoningText;
  return err;
}

// 服务不认思考参数时会回 400：识别这些关键词后去掉参数重试一次
function looksLikeParamError(raw) {
  return /reasoning_effort|unknown (field|parameter|name)|unrecognized|unsupported|not supported|invalid.{0,20}(parameter|argument|field)|extra fields/i.test(
    String(raw || '')
  );
}

// 服务端用 400 拒绝过思考参数的组合（协议 + 地址 + 模型 + 发的参数）：之后直接不发，
// 免得每一批都先吃一个 400 再重发（OpenAI 官方的非推理模型不认 reasoning_effort）。
// 只在 service worker 这一次生命周期里有效，回收重启后重新试一次
const rejectedThinking = new Set();

function thinkingKey(engine, baseUrl, model, mode, extra) {
  return [engine, String(baseUrl || '').trim().replace(/\/+$/, ''), model, mode, JSON.stringify(extra || {})].join('|');
}

export async function chat(opts) {
  const {
    engine = 'openai',
    baseUrl,
    apiKey,
    model,
    messages,
    temperature = 0.2,
    maxTokens = 2048,
    timeoutMs = 60000,
    deadline: requestedDeadline = 0,
    thinkingMode = 'auto',
    thinkingExtra = ''
  } = opts || {};

  if (!apiKey) throw new ApiError('还没有配置 API Key', 0, '');
  if (!model) throw new ApiError('还没有配置模型名', 0, '');

  const impl = engineOf(engine);
  // 绝对 deadline（毫秒时间戳）。不传时按默认 180s 预算从现在算起。
  const numericDeadline = Number(requestedDeadline);
  const deadline = Number.isFinite(numericDeadline) && numericDeadline > 0
    ? numericDeadline
    : Date.now() + CHAT_DEADLINE_MS;
  const expired = () => deadline - Date.now() <= 0;

  // 关闭思考的参数各家不同：能根据地址认出服务商时用它的专属参数
  const known = findProviderByBaseUrl(baseUrl);
  const offExtra = known && known.thinkingOff ? known.thinkingOff : null;

  let extra = {};
  if (thinkingMode === 'custom') extra = parseThinkingExtra(thinkingExtra);
  else if (thinkingMode === 'off' && offExtra) extra = offExtra;

  const cfg = { baseUrl, apiKey, model };
  // 第二遍用什么思考参数：服务不认参数 → 不发（auto）；预算被思考用完 → 关掉思考
  let retryThinking = { mode: 'auto' };
  const rejectKey = thinkingKey(engine, baseUrl, model, thinkingMode, extra);
  const firstMode = thinkingMode !== 'auto' && rejectedThinking.has(rejectKey) ? 'auto' : thinkingMode;

  // Strict quality review has a hard HTTP budget; one pass disables both hidden fallbacks.
  const maxPasses = opts.maxHttpAttempts === 1 ? 1 : 2;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    // 每次 HTTP 尝试 / 思考回退前都检查截止预算；到点直接失败且不可重试。
    if (expired()) throw deadlineError();
    const thinking = pass === 0 ? { mode: firstMode, extra } : retryThinking;
    const request = impl.buildRequest(cfg, {
      messages,
      temperature,
      maxTokens,
      extraHeaders: opts.extraHeaders,
      thinking
    });

    if (opts.beforeSend) await opts.beforeSend();
    // beforeSend 是异步的（要读存储），回来后可能已经到点。
    if (expired()) throw deadlineError();
    if (opts.meta) opts.meta.http = (opts.meta.http || 0) + 1;
    const { res, raw } = await sendOnce(request, timeoutMs, deadline);

    if (!res.ok) {
      const authCode = opts.onHttpError ? await opts.onHttpError(res.status, raw) : '';
      // 服务不认思考参数：去掉后重试一次。一个可选开关不应该让整页翻译挂掉
      if (!authCode && pass + 1 < maxPasses && firstMode !== 'auto' && res.status === 400 && looksLikeParamError(raw)) {
        rejectedThinking.add(rejectKey);
        continue;
      }
      const error = impl.parseError(res.status, raw);
      // 解析并尊重 Retry-After（秒 / HTTP-date）；等待上限在重试时再次套用。
      const retryAfter = parseRetryAfter(headerOf(res, 'retry-after'), Date.now());
      if (retryAfter !== null) {
        error.retryAfterMs = Math.min(retryAfter, Math.max(0, Number(RETRY_POLICY.retryAfterCapMs) || 0));
      }
      if (authCode) error.code = authCode;
      throw error;
    }

    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      throw new ApiError('接口返回的不是合法 JSON', res.status, raw.slice(0, 300));
    }

    const parsed = impl.parseResponse(data) || { text: '', reasoning: false };
    // usage 在“成功但解析失败 / content 为空”时也要记：请求已经产生费用
    if (opts.meta) {
      opts.meta.usages = opts.meta.usages || [];
      opts.meta.usages.push(parsed.usage || null);
      opts.meta.finishReasons = opts.meta.finishReasons || [];
      opts.meta.finishReasons.push(parsed.finishReason || '');
      opts.meta.reasoning = !!parsed.reasoning;
      opts.meta.finishReason = parsed.finishReason || '';
      opts.meta.contentLength = parsed.text.length;
    }
    if (!parsed.text) {
      // 思考把 token 预算用完了（DeepSeek deepseek-flash 默认开思考时常见）：关掉思考重试一次
      if (pass + 1 < maxPasses && thinkingMode !== 'off' && isLengthStop(parsed.finishReason)) {
        if (expired()) throw deadlineError();
        retryThinking = { mode: 'off', extra: offExtra || {} };
        continue;
      }
      if (parsed.error) throw new ApiError(parsed.error, res.status, 'finish_reason=' + (parsed.finishReason || '未知'));
      throw emptyContentError(parsed, res.status);
    }

    return parsed.text;
  }

  throw new ApiError('翻译失败', 0, '');
}

// 一次 HTTP 往返：空闲计时 + 总上限。
// 超时按"多久没收到任何数据"计，不按总时长：
// DeepSeek 等接口的非流式请求会立刻回响应头，生成期间持续发空行保活，
// 正文要等整批生成完才来。0.4.2 曾把总超时套在整个响应体上，生成超过 60 秒的批次
// 全被中止、重试 3 次也不会成功。现在每收到一块数据就重新计时；
// 另设一个总上限，防止保活不断但永远不出结果的连接一直占着并发名额。
async function sendOnce(request, timeoutMs, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw deadlineError();
  const controller = new AbortController();
  const idleMs = Math.max(5000, timeoutMs);
  // 剩余预算就是这次 fetch 的总上限；不能超过默认的 180s 总上限。
  const totalMs = Math.min(TOTAL_CAP_MS, remaining);
  const boundedByDeadline = remaining <= TOTAL_CAP_MS;
  let why = '';
  let whyKind = '';
  let idleTimer = 0;
  const touch = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      why = '超过 ' + Math.round(idleMs / 1000) + 's 没有收到数据';
      whyKind = 'idle';
      controller.abort();
    }, idleMs);
  };
  const totalTimer = setTimeout(() => {
    why = '超过 ' + Math.round(totalMs / 1000) + 's 仍未完成';
    whyKind = boundedByDeadline ? 'deadline' : 'total';
    controller.abort();
  }, totalMs);
  touch();

  let res;
  let raw;
  try {
    res = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: request.body,
      signal: controller.signal
    });
    raw = await readBody(res, touch);
  } catch (err) {
    if (why || (err && err.name === 'AbortError')) {
      if (whyKind === 'deadline') throw deadlineError();
      throw new ApiError('请求超时（' + (why || Math.round(idleMs / 1000) + 's') + '）', 0, '');
    }
    throw new ApiError('网络请求失败：' + (err && err.message ? err.message : String(err)), 0, '');
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(totalTimer);
  }

  return { res, raw };
}

// 模型列表：按引擎走各自的接口；设置页直接用表单里的地址和 Key 调（还没保存也能查）
export async function listModels(opts) {
  const { engine = 'openai', baseUrl, apiKey, timeoutMs = 15000 } = opts || {};
  if (!apiKey) throw new ApiError('还没有填写 API Key', 0, '');
  return engineOf(engine).listModels({ baseUrl, apiKey, timeoutMs });
}

// 边读边重置空闲计时；不支持流式读取的环境退回 res.text()
async function readBody(res, onData) {
  if (!res.body || !res.body.getReader) return res.text();
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onData();
    out += decoder.decode(value, { stream: true });
  }
  return out + decoder.decode();
}
