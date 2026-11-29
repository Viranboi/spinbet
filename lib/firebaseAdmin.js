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

async function verifyToken(header) {
  const match = String(header || "").match(/^Bearer (.+)$/i);
  if (!match) return null;
  try {
    return await verifier().verifyIdToken(match[1]);
  } catch {
    return null;
  }
}

module.exports = { init, db, verifyToken };
