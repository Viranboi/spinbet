const crypto = require("crypto");
const { init, verifyToken } = require("../lib/firebaseAdmin");
const { pack, unpack, compact, size } = require("../lib/claims");

const admin = init();
const ADMIN_EMAILS = ["blackviran@gmail.com", "freelancerviran@gmail.com"];
const MIN_RWF = 6500;
const MIN_WITHDRAW_USD = 100;
const RWF_PER_USD = 1400;
const WINDOW_MS = 15 * 60 * 1000;
const COPY_BET_CODE = "#9027VIR7289P";
const NARDOPAY_API_BASE =
  process.env.NARDOPAY_API_BASE ||
  "https://mczqwqsvumfsneoknlep.supabase.co/functions/v1";
const NARDOPAY_WINDOW_MS = 24 * 60 * 60 * 1000;
const NARDOPAY_FEE_RATE = (fallback, name) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : fallback;
};
const NARDOPAY_MOBILE_FEE_RATE = NARDOPAY_FEE_RATE(0.155, "NARDOPAY_MOBILE_FEE_RATE");
const NARDOPAY_CARD_FEE_RATE = NARDOPAY_FEE_RATE(0.17, "NARDOPAY_CARD_FEE_RATE");

function json(res, status, body) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  return res.status(status).json(body);
}

function isAdmin(user) {
  return !!user && ADMIN_EMAILS.includes(String(user.email || "").toLowerCase());
}

function phoneOk(phone) {
  return /^7[0-9]{8}$/.test(String(phone || ""));
}

function normalizePhone(input) {
  const digits = String(input || "").replace(/\D/g, "");
  if (digits.startsWith("250") && digits.length === 12) return digits.slice(3);
  if (digits.startsWith("0") && digits.length === 10) return digits.slice(1);
  return digits;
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
  const compacted = compact(claims, key);
  const bytes = size(compacted);
  if (bytes > 1000) throw new Error(`Claims payload too large (${bytes} bytes)`);
  await admin.auth().setCustomUserClaims(uid, compacted);
  return value;
}

async function listClaimUsers(key) {
  const items = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    for (const record of page.users) {
      const claim = unpack(record.customClaims?.[key]);
      if (!claim) continue;
      items.push({
        ...claim,
        id: record.uid,
        uid: record.uid,
        userId: record.uid,
        userName: record.displayName || claim.userName || "Player",
        email: record.email || claim.email || "",
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

function nardoConfig() {
  const currency = String(process.env.NARDOPAY_CURRENCY || "").trim().toUpperCase();
  const ratePerUsd = Number(process.env.NARDOPAY_RATE_PER_USD);
  const apiKey = String(process.env.NARDOPAY_API_KEY || "").trim();
  const webhookSecret = String(process.env.NARDOPAY_WEBHOOK_SECRET || "").trim();
  const enabled = !!apiKey && !!webhookSecret && !!currency && Number.isFinite(ratePerUsd) && ratePerUsd > 0;
  return {
    enabled,
    currency: currency || "",
    ratePerUsd: enabled ? ratePerUsd : 0,
    minRwf: MIN_RWF,
    minWithdrawUsd: MIN_WITHDRAW_USD,
    windowMs: NARDOPAY_WINDOW_MS,
    mobileFeeRate: NARDOPAY_MOBILE_FEE_RATE,
    cardFeeRate: NARDOPAY_CARD_FEE_RATE,
  };
}

function publicOrigin(req) {
  if (process.env.NARDOPAY_SITE_URL) return String(process.env.NARDOPAY_SITE_URL).replace(/\/$/, "");
  const host = String(req?.headers?.["x-forwarded-host"] || req?.headers?.host || "").split(",")[0].trim();
  if (host) {
    const proto = String(req?.headers?.["x-forwarded-proto"] || "https").split(",")[0].trim() || "https";
    return `${proto}://${host}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "https://aviatorpredictor.store";
}

function nardoAmountFor(amountRwf, method) {
  const config = nardoConfig();
  const feeRate = method === "card" ? config.cardFeeRate : config.mobileFeeRate;
  const amountUsd = Math.round((amountRwf / RWF_PER_USD) * 100) / 100;
  const amountNardo = Math.round((amountRwf / (1 + feeRate)) * 1000) / 1000;
  return { amountUsd, amountNardo, currency: config.currency, feeRate };
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  const body = req.body || {};
  const action = body.action;
  if (action === "nardoConfig") {
    return json(res, 200, { ok: true, config: nardoConfig() });
  }
  const authHeader = String(req.headers.authorization || req.headers.Authorization || "");
  const hasBearer = /^Bearer\s+\S+$/i.test(authHeader);
  const user = hasBearer ? await verifyToken(authHeader) : null;
  if (!user) return json(res, 401, { error: "Sign in to continue", hasAuth: !!authHeader, hasBearer });

  try {
    if (action === "depositCreate") {
      const amountRwf = Math.round(Number(body.amountRwf));
      const phone = normalizePhone(body.phone);
      if (!Number.isFinite(amountRwf) || amountRwf < MIN_RWF || amountRwf > 5000000) {
        return json(res, 400, { error: `Amount must be between ${MIN_RWF.toLocaleString()} and 5,000,000 RWF` });
      }
      if (!phoneOk(phone)) return json(res, 400, { error: "Enter a valid MTN MoMo number starting with 7" });
      const clientId = String(body.clientId || "");
      if (clientId) {
        const existing = await getClaim(user.uid, "momoRequest");
        if (existing?.clientId === clientId) {
          return json(res, 200, { ok: true, item: { ...existing, id: user.uid } });
        }
      }
      const createdAt = Date.now();
      const item = {
        id: user.uid,
        clientId,
        uid: user.uid,
        userId: user.uid,
        userName: user.name || user.email || "User",
        email: user.email || "",
        phone,
        amountRwf,
        amountUsd: Math.round((amountRwf / RWF_PER_USD) * 100) / 100,
        status: "waiting",
        paidDeclared: false,
        createdAt,
        expiresAt: createdAt + WINDOW_MS,
        codeRequired: false,
        codeVerified: false,
        code: "",
      };
      await setClaim(user.uid, "momoRequest", item);
      return json(res, 200, { ok: true, item });
    }

    if (action === "depositList") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      return json(res, 200, { ok: true, items: await listClaimUsers("momoRequest") });
    }

    if (action === "withdrawGet") {
      const item = await getClaim(user.uid, "withdrawRequest");
      return json(res, 200, { ok: true, item: item ? { ...item, id: user.uid } : null });
    }

    if (action === "copyBetSubmit") {
      const code = String(body.code || "").trim().toUpperCase();
      if (code !== COPY_BET_CODE) return json(res, 400, { error: "Invalid copy betting code" });
      const item = {
        code,
        createdAt: Date.now(),
        userName: user.name || user.email || "Player",
        email: user.email || "",
      };
      await setClaim(user.uid, "copyBetCode", item);
      return json(res, 200, { ok: true, item });
    }

    if (action === "copyBetList") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      return json(res, 200, { ok: true, items: await listClaimUsers("copyBetCode") });
    }

    if (action === "copyBetClear") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      const uid = String(body.id || body.uid || "");
      if (!uid) return json(res, 400, { error: "id is required" });
      await setClaim(uid, "copyBetCode", null);
      return json(res, 200, { ok: true });
    }

    if (action === "nardoConfig") {
      return json(res, 200, { ok: true, config: nardoConfig() });
    }

    if (action === "nardoCreate") {
      const config = nardoConfig();
      if (!config.enabled) {
        return json(res, 503, { error: "NardoPay is not set up yet. Use MTN MoMo for now." });
      }
      const amountRwf = Math.round(Number(body.amountRwf));
      if (!Number.isFinite(amountRwf) || amountRwf < MIN_RWF || amountRwf > 5000000) {
        return json(res, 400, { error: `Amount must be between ${MIN_RWF.toLocaleString()} and 5,000,000 RWF` });
      }
      const method = String(body.paymentMethod || "mobile_money") === "card" ? "card" : "mobile_money";
      const clientId = String(body.clientId || "");
      const existing = await getClaim(user.uid, "nardoRequest");
      if (
        clientId &&
        existing?.clientId === clientId &&
        existing.paymentMethod === method &&
        existing.status === "waiting"
      ) {
        return json(res, 200, { ok: true, item: { ...existing, id: existing.depositId } });
      }
      const { amountUsd, amountNardo, currency, feeRate } = nardoAmountFor(amountRwf, method);
      const createdAt = Date.now();
      const depositId = `NP-${createdAt.toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const origin = publicOrigin(req);
      const metadata = {
        app: "spinbet",
        type: "deposit",
        depositId,
        uid: user.uid,
        email: user.email || "",
        userName: user.name || user.email || "User",
        amountRwf,
        amountUsd,
        amountNardo,
        checkoutTotalRwf: amountRwf,
        checkoutFeeRate: feeRate,
        paymentMethod: method,
        currency,
      };
      const apiMetadata = {
        ...metadata,
        payload_padding: crypto.randomBytes(768).toString("hex"),
      };
      const item = {
        id: depositId,
        depositId,
        clientId,
        uid: user.uid,
        userId: user.uid,
        userName: user.name || user.email || "User",
        email: user.email || "",
        amountRwf,
        amountUsd,
        amountNardo,
        checkoutTotalRwf: amountRwf,
        checkoutFeeRate: feeRate,
        paymentMethod: method,
        currency,
        status: "waiting",
        credited: false,
        createdAt,
        expiresAt: createdAt + NARDOPAY_WINDOW_MS,
      };

      console.log("nardoCreate start", depositId, amountRwf, amountNardo, currency, JSON.stringify(body).length);
      const response = await fetch(`${NARDOPAY_API_BASE}/create-payment-link-api`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${String(process.env.NARDOPAY_API_KEY).trim()}`,
        },
        body: JSON.stringify({
          link_type: "payment",
          product_name: `SpinBet deposit ${depositId}`,
          amount_mode: "fixed",
          amount: amountNardo,
          currency,
          description: `SpinBet balance deposit for ${user.email || user.uid}`,
          metadata: apiMetadata,
          webhook_url: `${origin}/api/nardopay-webhook`,
          redirect_url: `${origin}/deposit?nardo=${depositId}`,
        }),
      });
      const created = await response.json().catch(() => ({}));
      console.log("nardoCreate response", depositId, response.status, created?.success ? "ok" : "failed");
      if (!response.ok || !created?.url) {
        const detail = created?.error || created?.message || created?.detail || created?.description || "NardoPay could not create the payment link";
        const message = typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 300);
        console.error("nardoCreate failed", response.status, message);
        throw new Error(message);
      }
      item.paymentUrl = created.url;
      item.linkId = created.link_id || "";
      item.linkCode = created.link_code || "";
      await setClaim(user.uid, "nardoRequest", item);
      return json(res, 200, { ok: true, item, config });
    }

    if (action === "nardoGet") {
      const item = await getClaim(user.uid, "nardoRequest");
      return json(res, 200, { ok: true, item: item ? { ...item, id: item.depositId || user.uid } : null });
    }

    if (action === "nardoCancel") {
      const item = await getClaim(user.uid, "nardoRequest");
      if (!item) return json(res, 404, { error: "NardoPay request not found" });
      if (item.status !== "waiting") return json(res, 409, { error: `Request is already ${item.status}` });
      item.status = "cancelled";
      item.cancelledAt = Date.now();
      await setClaim(user.uid, "nardoRequest", item);
      return json(res, 200, { ok: true, item: { ...item, id: item.depositId || user.uid } });
    }

    if (action === "nardoCreditDone") {
      const item = await getClaim(user.uid, "nardoRequest");
      if (!item) return json(res, 404, { error: "NardoPay request not found" });
      if (item.status === "completed" && !item.credited) {
        item.credited = true;
        item.creditedAt = Date.now();
        await setClaim(user.uid, "nardoRequest", item);
      }
      return json(res, 200, { ok: true, item: { ...item, id: item.depositId || user.uid } });
    }

    if (action === "nardoList") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      return json(res, 200, { ok: true, items: await listClaimUsers("nardoRequest") });
    }

    if (action === "nardoDecide") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      const uid = String(body.id || body.uid || "");
      if (!uid) return json(res, 400, { error: "id is required" });
      const item = await getClaim(uid, "nardoRequest");
      if (!item) return json(res, 404, { error: "NardoPay request not found" });
      const decision = String(body.status || "");
      if (!["approved", "cancelled", "rejected"].includes(decision)) {
        return json(res, 400, { error: "Invalid decision" });
      }
      if (decision === "cancelled" || decision === "rejected") {
        if (!["waiting", "expired"].includes(item.status)) {
          return json(res, 409, { error: `Request is already ${item.status}` });
        }
        item.status = decision;
        item.decidedAt = Date.now();
        item.decidedBy = user.email;
        await setClaim(uid, "nardoRequest", item);
        return json(res, 200, { ok: true, item: { ...item, id: item.depositId || uid } });
      }
      if (item.status !== "completed") {
        return json(res, 409, { error: "Only completed payments can be approved" });
      }
      item.credited = true;
      item.creditedAt = Date.now();
      item.approvedAt = Date.now();
      item.approvedBy = user.email;
      await setClaim(uid, "nardoRequest", item);
      return json(res, 200, { ok: true, item: { ...item, id: item.depositId || uid } });
    }

    const id = String(body.id || "");
    if (!id && !["withdrawCreate", "withdrawList"].includes(action)) return json(res, 400, { error: "id is required" });

    if (["depositGet", "depositCancel", "depositVerifyCode", "depositMarkPaid", "depositDecide", "depositAskCode"].includes(action)) {
      const item = await getClaim(id, "momoRequest");
      if (!item) return json(res, 404, { error: "Deposit request not found" });
      const owns = id === user.uid;

      if (action === "depositGet") {
        if (!owns && !isAdmin(user)) return json(res, 403, { error: "Not your request" });
        return json(res, 200, { ok: true, item: { ...item, id } });
      }

      if (action === "depositDecide" || action === "depositAskCode") {
        if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
        if (action === "depositAskCode") {
          if (item.status !== "waiting") return json(res, 409, { error: `Request is already ${item.status}` });
          item.codeRequired = true;
          item.codeVerified = false;
          item.code = String(Math.floor(100000 + Math.random() * 900000));
          item.codeSentAt = Date.now();
          await setClaim(id, "momoRequest", item);
          return json(res, 200, { ok: true, code: item.code });
        }
        const decision = String(body.status || "");
        if (!["approved", "rejected", "cancelled"].includes(decision)) {
          return json(res, 400, { error: "Invalid decision" });
        }
        if (item.status !== "waiting") return json(res, 409, { error: `Request is already ${item.status}` });
        item.status = decision;
        item.decidedAt = Date.now();
        item.decidedBy = user.email;
        await setClaim(id, "momoRequest", item);
        return json(res, 200, { ok: true, item });
      }

      if (!owns) return json(res, 403, { error: "Not your request" });
      if (item.status !== "waiting") return json(res, 409, { error: `Request is already ${item.status}` });

      if (action === "depositCancel") {
        item.status = "cancelled";
        item.decidedAt = Date.now();
        await setClaim(id, "momoRequest", item);
        return json(res, 200, { ok: true, item });
      }

      if (action === "depositMarkPaid") {
        item.paidDeclared = true;
        item.paidDeclaredAt = Date.now();
        await setClaim(id, "momoRequest", item);
        return json(res, 200, { ok: true, item });
      }

      if (!item.codeRequired) return json(res, 409, { error: "No code was requested" });
      if (item.expiresAt && Date.now() > item.expiresAt) return json(res, 410, { error: "Request has expired" });
      if (String(body.code || "").replace(/\s|-/g, "") !== String(item.code || "")) {
        return json(res, 401, { error: "Incorrect code" });
      }
      item.codeVerified = true;
      item.codeVerifiedAt = Date.now();
      await setClaim(id, "momoRequest", item);
      return json(res, 200, { ok: true, item });
    }

    if (action === "withdrawCreate") {
      const amountUsd = Math.round(Number(body.amountUsd) * 100) / 100;
      const phone = String(body.phone || "").trim();
      if (!Number.isFinite(amountUsd) || amountUsd < MIN_WITHDRAW_USD) {
        return json(res, 400, { error: `Minimum withdraw is $${MIN_WITHDRAW_USD}` });
      }
      if (!/^0?7[89]\d{7,8}$/.test(phone.replace(/\D/g, ""))) {
        return json(res, 400, { error: "Enter a valid MTN phone number" });
      }
      const createdAt = Date.now();
      const item = {
        id: user.uid,
        uid: user.uid,
        userId: user.uid,
        userName: user.name || user.email || "User",
        email: user.email || "",
        phone,
        amount: amountUsd,
        status: "pending",
        ts: createdAt,
        createdAt,
      };
      await setClaim(user.uid, "withdrawRequest", item);
      return json(res, 200, { ok: true, item });
    }

    if (action === "withdrawList") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      return json(res, 200, { ok: true, items: await listClaimUsers("withdrawRequest") });
    }

    if (action === "withdrawDecide") {
      if (!isAdmin(user)) return json(res, 403, { error: "Support only" });
      const item = await getClaim(id, "withdrawRequest");
      if (!item) return json(res, 404, { error: "Withdrawal not found" });
      const status = String(body.status || "");
      if (!["completed", "rejected", "cancelled"].includes(status)) return json(res, 400, { error: "Invalid decision" });
      if (status === "rejected") {
        const reason = String(body.reason || "").trim().slice(0, 300);
        if (!reason) return json(res, 400, { error: "Type a rejection reason" });
        item.reason = reason;
      } else {
        delete item.reason;
      }
      item.status = status;
      item.decidedAt = Date.now();
      await setClaim(id, "withdrawRequest", item);
      return json(res, 200, { ok: true, item });
    }

    return json(res, 400, { error: "Unknown action" });
  } catch (error) {
    console.error("payment-store error", action, error?.message || error);
    return json(res, 500, { error: error.message || "Request failed" });
  }
};
