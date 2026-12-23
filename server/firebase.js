import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, "..", ".env");
dotenv.config({ path: envPath });

function parseServiceAccount(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readServiceAccountFromEnvFile() {
  if (!fs.existsSync(envPath)) return null;
  const text = fs.readFileSync(envPath, "utf8");
  const marker = "FIREBASE_SERVICE_ACCOUNT=";
  const index = text.indexOf(marker);
  if (index < 0) return null;
  return parseServiceAccount(text.slice(index + marker.length).trim());
}

function loadCredential() {
  const account =
    parseServiceAccount(process.env.FIREBASE_SERVICE_ACCOUNT) || readServiceAccountFromEnvFile();
  if (!account) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is required (JSON string of a Firebase service account key)."
    );
  }
  return admin.credential.cert(account);
}

if (!admin.apps.length) {
  admin.initializeApp({ credential: loadCredential() });
}

export const firestore = admin.firestore();
export const FieldValue = admin.firestore.FieldValue;
