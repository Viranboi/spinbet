let cached;

function init() {
  if (cached) return cached;
  const admin = require("firebase-admin");
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (raw) {
      let serviceAccount;
      try {
        serviceAccount = JSON.parse(raw);
      } catch {
        serviceAccount = JSON.parse(raw.replace(/\\n/g, "\n"));
      }
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id,
      });
    } else if (process.env.FIREBASE_PROJECT_ID) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId: process.env.FIREBASE_PROJECT_ID,
      });
    } else {
      admin.initializeApp();
    }
  }
  cached = admin;
  return admin;
}

function db() {
  return init().firestore();
}

async function verifyToken(header) {
  const match = String(header || "").match(/^Bearer (.+)$/i);
  if (!match) return null;
  try {
    return await init().auth().verifyIdToken(match[1]);
  } catch {
    return null;
  }
}

module.exports = { init, db, verifyToken };
