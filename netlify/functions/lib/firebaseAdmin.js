const PROJECT_ID = "letsbet-platform";

function getServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    try {
      return JSON.parse(raw.replace(/\\n/g, "\n"));
    } catch {
      return null;
    }
  }
}

let cachedToken = null;
let cachedTokenExp = 0;

function b64url(input) {
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input)
    : ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : Buffer.from(String(input));
  let str = "";
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signRs256(privateKeyPem, data) {
  const pem = String(privateKeyPem || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  if (!pem) throw new Error("Missing service account private key");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const key = await subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const sig = await subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(data));
    return b64url(sig);
  }
  const nodeCrypto = require("node:crypto");
  const signer = nodeCrypto.createSign("RSA-SHA256");
  signer.update(data); signer.end();
  return signer.sign(privateKeyPem).toString("base64url");
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedTokenExp - 60 > now) return cachedToken;
  const sa = getServiceAccount();
  if (!sa?.client_email || !sa?.private_key) throw new Error("FIREBASE_SERVICE_ACCOUNT not configured");
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })));
  const jwt = `${header}.${payload}.${await signRs256(sa.private_key, `${header}.${payload}`)}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || "Could not get Google access token");
  cachedToken = data.access_token;
  cachedTokenExp = now + Number(data.expires_in || 3600);
  return cachedToken;
}

async function authFetch(path, body) {
  const token = await getAccessToken();
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Identity Toolkit error ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function parseUser(record) {
  if (!record) return null;
  let customClaims = {};
  try { customClaims = record.customAttributes ? JSON.parse(record.customAttributes) : {}; } catch {}
  return {
    uid: record.localId,
    email: record.email || "",
    displayName: record.displayName || "",
    customClaims,
  };
}

async function getUser(uid) {
  try {
    const data = await authFetch("/accounts:lookup", { localId: [uid] });
    return parseUser((data.users || [])[0]);
  } catch {
    return null;
  }
}

async function setCustomUserClaims(uid, claims) {
  await authFetch("/accounts:update", {
    localId: uid,
    customAttributes: JSON.stringify(claims || {}),
  });
}

async function listUsers(maxResults = 1000, nextPageToken) {
  const token = await getAccessToken();
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (nextPageToken) params.set("nextPageToken", nextPageToken);
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:batchGet?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Identity Toolkit error ${res.status}`);
  return {
    users: (data.users || []).map(parseUser).filter(Boolean),
    pageToken: data.nextPageToken || "",
  };
}

function init() {
  // Compatibility shim for old code paths; no firebase-admin needed.
  return {
    auth() {
      return { getUser, setCustomUserClaims, listUsers: async (max, pageToken) => listUsers(max, pageToken) };
    },
  };
}

function db() {
  throw new Error("Firestore admin db() is not available in Workers build");
}

const FIREBASE_WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || "AIzaSyAfylH8YEQvoKpYKy-XlM9lfcuv4jcSHLQ";

async function verifyTokenViaApiKey(token) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: token }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  const user = parseUser((data.users || [])[0]);
  if (!user?.uid) return null;
  return { uid: user.uid, email: user.email || "", name: user.displayName || user.email || "" };
}

async function verifyTokenViaLookup(token) {
  const data = await authFetch("/accounts:lookup", { idToken: token });
  const user = parseUser((data.users || [])[0]);
  if (!user?.uid) return null;
  return {
    uid: user.uid,
    email: user.email || "",
    name: user.displayName || user.email || "",
  };
}

async function verifyTokenViaGoogle(token) {
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(token)}`);
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || data.aud !== PROJECT_ID) return null;
  const iss = String(data.iss || "");
  if (iss !== `https://securetoken.google.com/${PROJECT_ID}` && iss !== "https://accounts.google.com") return null;
  return {
    uid: data.sub || data.user_id,
    email: data.email || "",
    name: data.name || data.email || "",
    picture: data.picture || "",
  };
}

async function verifyToken(header) {
  const match = String(header || "").match(/^Bearer (.+)$/i);
  if (!match) return null;
  const token = match[1];
  try {
    const user = await verifyTokenViaApiKey(token);
    if (user) return user;
  } catch {}
  try {
    const user = await verifyTokenViaLookup(token);
    if (user) return user;
  } catch {}
  try {
    return await verifyTokenViaGoogle(token);
  } catch {
    return null;
  }
}

module.exports = { init, db, verifyToken, getUser, setCustomUserClaims, listUsers };
