// 同步、确定性的稳定摘要工具（纯 ESM，不依赖 Node crypto / Web Crypto / 浏览器全局）。
// 用途：把网页上下文（标题 / 章节 / 相邻正文 / 缩写定义）变成缓存身份，缓存键里只出现摘要，
// 不再原样嵌入页面文字。同一内容（对象键顺序无关）→ 同一摘要；不同内容 → 不同摘要。
// - 版本前缀 h1：算法（SHA-256 + canonical JSON）变化时递增，旧缓存自然失效。
// - 截取 128 bit（32 个十六进制字符）：对缓存键足够低碰撞，又不明显拉长键长。
export const STABLE_HASH_VERSION = 'h1';

// 与 JSON.stringify 一样忽略 undefined / function / symbol 的对象键、数组里把它们写成 null，
// 但对象键按字典序排列，保证同一份数据无论构造顺序都得到同一字符串。
export function canonicalJson(value) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'string' || type === 'boolean') return JSON.stringify(value);
  if (type === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  if (Array.isArray(value)) {
    return '[' + value.map((item) => {
      const kind = typeof item;
      return item === undefined || kind === 'function' || kind === 'symbol' ? 'null' : canonicalJson(item);
    }).join(',') + ']';
  }
  if (type === 'object') {
    const parts = [];
    Object.keys(value).sort().forEach((key) => {
      const item = value[key];
      const kind = typeof item;
      if (item === undefined || kind === 'function' || kind === 'symbol') return;
      parts.push(JSON.stringify(key) + ':' + canonicalJson(item));
    });
    return '{' + parts.join(',') + '}';
  }
  return 'null';
}

function utf8Bytes(text) {
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      } else {
        code = 0xfffd; // 落单的高代理项按 UTF-8 规范替换
      }
    } else if (code >= 0xd800 && code <= 0xdfff) {
      code = 0xfffd; // 落单的低代理项
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const rotr = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256Hex(text) {
  const bytes = utf8Bytes(String(text));
  const bitLen = bytes.length * 8;
  const total = ((bytes.length + 9 + 63) >> 6) << 6;
  const data = new Uint8Array(total);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const high = Math.floor(bitLen / 0x100000000);
  const low = bitLen >>> 0;
  data[total - 8] = (high >>> 24) & 255;
  data[total - 7] = (high >>> 16) & 255;
  data[total - 6] = (high >>> 8) & 255;
  data[total - 5] = high & 255;
  data[total - 4] = (low >>> 24) & 255;
  data[total - 3] = (low >>> 16) & 255;
  data[total - 2] = (low >>> 8) & 255;
  data[total - 1] = low & 255;

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = (data[off + i * 4] << 24) | (data[off + i * 4 + 1] << 16) | (data[off + i * 4 + 2] << 8) | data[off + i * 4 + 3];
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
    h5 = (h5 + f) | 0;
    h6 = (h6 + g) | 0;
    h7 = (h7 + h) | 0;
  }

  let hex = '';
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((word) => {
    const value = word >>> 0;
    for (let shift = 28; shift >= 0; shift -= 4) hex += '0123456789abcdef'[(value >>> shift) & 15];
  });
  return hex;
}

// 带用途域分隔的稳定摘要：返回值形如 `h1:<32 个十六进制字符>`（SHA-256 截 128 bit）。
// purpose 不同 → 相同数据也得到不同摘要，避免跨功能互相复用缓存身份。
export function stableHash(value, purpose) {
  const payload = (purpose ? String(purpose) : '') + '\u0000' + canonicalJson(value);
  return STABLE_HASH_VERSION + ':' + sha256Hex(payload).slice(0, 32);
}

// 文本直接摘要（不经过 JSON 编码）。
export function stableTextHash(text, purpose) {
  const payload = (purpose ? String(purpose) : '') + '\u0000' + String(text == null ? '' : text);
  return STABLE_HASH_VERSION + ':' + sha256Hex(payload).slice(0, 32);
}
