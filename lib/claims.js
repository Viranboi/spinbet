const zlib = require("zlib");

const PREFIX = "z1:";

function pack(value) {
  if (value === null || value === undefined) return value;
  const raw = typeof value === "string" ? value : JSON.stringify(value);
  const packed = PREFIX + zlib.deflateSync(raw, { level: 9 }).toString("base64");
  return Buffer.byteLength(JSON.stringify(packed)) < Buffer.byteLength(JSON.stringify(value)) ? packed : value;
}

function unpack(value) {
  if (typeof value === "string" && value.startsWith(PREFIX)) {
    try {
      const decoded = zlib.inflateSync(Buffer.from(value.slice(PREFIX.length), "base64")).toString("utf8");
      try {
        return JSON.parse(decoded);
      } catch {
        return decoded;
      }
    } catch {
      return null;
    }
  }
  return value;
}

function normalize(claims) {
  const out = {};
  for (const [key, value] of Object.entries(claims || {})) out[key] = pack(unpack(value));
  return out;
}

function size(claims) {
  return Buffer.byteLength(JSON.stringify(claims || {}));
}

function compact(claims, keepKey) {
  const out = normalize(claims);
  const priority = [keepKey, "nardoRequest", "withdrawRequest", "momoRequest", "copyBetCode"].filter(Boolean);
  for (const key of Object.keys(out)) {
    if (size(out) <= 900) break;
    if (!priority.includes(key)) delete out[key];
  }
  for (const key of ["copyBetCode", "withdrawRequest", "momoRequest", "nardoRequest"]) {
    if (size(out) <= 900) break;
    if (key === keepKey || !out[key]) continue;
    const item = unpack(out[key]);
    const terminal = item?.status && !["waiting", "pending"].includes(item.status);
    const old = item?.createdAt && Date.now() - item.createdAt > 60 * 60 * 1000;
    if (terminal || old) delete out[key];
  }
  for (const key of ["copyBetCode", "withdrawRequest", "momoRequest", "nardoRequest"]) {
    if (size(out) <= 900) break;
    if (key !== keepKey) delete out[key];
  }
  if (size(out) > 900) {
    for (const key of Object.keys(out)) {
      if (size(out) <= 900) break;
      if (key !== keepKey) delete out[key];
    }
  }
  return out;
}

module.exports = { pack, unpack, normalize, compact, size };
