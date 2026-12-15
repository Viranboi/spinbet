let cached;

const PROJECT_ID = "letsbet-platform";

function init() {
  if (cached) return cached;
  const admin = require("firebase-admin");
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw) {
      try {
        let serviceAccount;
        try {
          serviceAccount = JSON.parse(raw);
        } catch {
          serviceAccount = JSON.parse(raw.replace(/\\n/g, "\n"));
        }
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
          projectId: serviceAccount.project_id || PROJECT_ID,
        });
        cached = admin;
        return admin;
      } catch {}
    }
    const projectId = process.env.FIREBASE_PROJECT_ID || PROJECT_ID;
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId,
      });
    } else {
      admin.initializeApp({ projectId });
    }
  }
  cached = admin;
  return admin;
}

function db() {
  return init().firestore();
}

let verifierApp;

function verifier() {
  const admin = require("firebase-admin");
  if (!verifierApp) {
    try {
      verifierApp = admin.app("token-verifier");
    } catch {
      verifierApp = admin.initializeApp({ projectId: PROJECT_ID }, "token-verifier");
    }
  }
  return verifierApp.auth();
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
    const decoded = await verifier().verifyIdToken(token);
    if (decoded?.uid) return decoded;
  } catch {}
  try {
    return await verifyTokenViaGoogle(token);
  } catch {
    return null;
  }
}

module.exports = { init, db, verifyToken };
