import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

function loadCredential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is required (JSON string of a Firebase service account key)."
    );
  }
  return admin.credential.cert(JSON.parse(raw));
}

if (!admin.apps.length) {
  admin.initializeApp({ credential: loadCredential() });
}

export const firestore = admin.firestore();
export const FieldValue = admin.firestore.FieldValue;