const crypto = require("crypto");
const { init } = require("../lib/firebaseAdmin");
const { pack, unpack, compact } = require("../lib/claims");

const admin = init();

function json(res, status, body) {
  return res.status(status).json(body);
}

async function getUser(uid) {
  try {
    return await admin.auth().getUser(uid);
  } catch {
    return null;
  }
}

async function getClaim(uid, key) {
  const record = await getUser(uid);
  const value = record?.customClaims?.[key];
  return value ? unpack(value) : null;
}

async function setClaim(uid, key, value) {
  const record = await getUser(uid);
  if (!record) throw new Error("User account not found");
  const claims = { ...(record.customClaims || {}) };
  if (value === null) delete claims[key];
  else claims[key] = pack(value);
  await admin.auth().setCustomUserClaims(uid, compact(claims, key));
}

function signatureOk(raw, signature, secret) {
  const received = Buffer.from(String(signature || ""), "hex");
  const expected = crypto.createHmac("sha256", secret).update(raw).digest();
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

async function readRawBody(req) {
  if (typeof req.body === "string" && req.body) return req.body;
  if (req.rawBody && typeof req.rawBody === "string") return req.rawBody;
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    try { return JSON.stringify(req.body); } catch {}
  }
  if (typeof req.on === "function") {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8");
  }
  return "";
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  const secret = String(process.env.NARDOPAY_WEBHOOK_SECRET || "").trim();
  if (!secret) return json(res, 503, { error: "Webhook secret not configured" });

  let raw;
  try {
    raw = await readRawBody(req);
  } catch {
    return json(res, 400, { error: "Could not read webhook body" });
  }
  if (!raw) return json(res, 200, { ok: true, ignored: "empty_body" });

  const signature = req.headers["x-nardopay-signature"];
  if (!signature) {
    return json(res, 200, { ok: true, ignored: "missing_signature" });
  }
  if (!signatureOk(raw, signature, secret)) {
    return json(res, 403, { error: "Invalid signature" });
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json(res, 400, { error: "Invalid JSON" });
  }

  const event = String(payload.event || "");
  if (!["payment.completed", "payment.failed"].includes(event)) {
    return json(res, 200, { ok: true, ignored: event || "unknown" });
  }

  const metadata = payload.metadata || {};
  const uid = String(metadata.uid || "");
  const depositId = String(metadata.depositId || "");
  if (!uid || !depositId) return json(res, 400, { error: "Missing deposit metadata" });

  const item = await getClaim(uid, "nardoRequest");
  if (!item || item.depositId !== depositId) {
    return json(res, 404, { error: "Deposit request not found" });
  }

  const delivery = String(req.headers["x-nardopay-delivery"] || "");
  if (delivery && item.lastDelivery === delivery) {
    return json(res, 200, { ok: true, duplicate: true });
  }

  const paidAmount = Number(payload.amount);
  const expectedAmount = Number(item.amountNardo);
  const feeRate = Number(item.checkoutFeeRate) || 0;
  const expectedCheckoutTotal = Math.round(expectedAmount * (1 + feeRate) * 100) / 100;
  const amountMatches =
    Number.isFinite(paidAmount) &&
    Number.isFinite(expectedAmount) &&
    (Math.abs(paidAmount - expectedAmount) <= 0.01 ||
      Math.abs(paidAmount - expectedCheckoutTotal) <= 0.01);
  if (!amountMatches) {
    return json(res, 400, { error: "Payment amount does not match the request" });
  }
  const paidCurrency = String(payload.currency || "").toUpperCase();
  const expectedCurrency = String(item.currency || "").toUpperCase();
  if (expectedCurrency && paidCurrency && paidCurrency !== expectedCurrency) {
    return json(res, 400, { error: "Payment currency does not match the request" });
  }

  item.lastDelivery = delivery;
  item.webhookEvent = event;
  item.webhookAt = Date.now();
  item.transactionId = String(payload.transaction_id || "");
  item.reference = String(payload.reference || "");
  item.payerEmail = String(payload.payer_email || "");
  item.payerName = String(payload.payer_name || "");
  item.paidAmount = paidAmount;
  item.paidCurrency = paidCurrency || expectedCurrency;

  if (event === "payment.completed") {
    item.status = "completed";
    item.paidAt = Date.now();
    if (item.credited !== true) item.credited = false;
  } else {
    item.status = "failed";
    item.failedAt = Date.now();
  }

  await setClaim(uid, "nardoRequest", item);
  return json(res, 200, { ok: true, event, depositId });
};
