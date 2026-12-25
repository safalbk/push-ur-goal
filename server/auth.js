import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { firestore } from "./firebase.js";

const scrypt = promisify(scryptCb);

export const ACCESS_TTL_MS = 5 * 60 * 1000;
export const REFRESH_TTL_MS = 24 * 60 * 60 * 1000;
export const DELETED_TOKEN_KEEP_MS = 2 * 24 * 60 * 60 * 1000;
export const TOKEN_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const usersCol = () => firestore.collection("users");
const tokensCol = () => firestore.collection("tokens");

function nowIso(ms = Date.now()) {
  return new Date(ms).toISOString();
}

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function newToken() {
  return randomBytes(32).toString("base64url");
}

async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const hash = (await scrypt(password, salt, 64)).toString("hex");
  return { salt, hash };
}

function passwordsMatch(expectedHex, actualHex) {
  const expected = Buffer.from(expectedHex, "hex");
  const actual = Buffer.from(actualHex, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function normalizeEmail(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export function validateCredentials({ email, password, name, requireName = false }) {
  const nextEmail = normalizeEmail(email);
  const nextPassword = String(password || "");
  const nextName = String(name || "").trim();

  if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
    return { error: "Enter a valid email" };
  }
  if (nextPassword.length < 6) {
    return { error: "Password must be at least 6 characters" };
  }
  if (requireName && !nextName) {
    return { error: "Name is required" };
  }
  return { email: nextEmail, password: nextPassword, name: nextName || "Player" };
}

async function findUserByEmail(email) {
  const snap = await usersCol().where("email", "==", email).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...doc.data() };
}

export async function getUserById(userId) {
  const snap = await usersCol().doc(userId).get();
  if (!snap.exists) return null;
  const data = snap.data();
  return {
    id: snap.id,
    email: data.email,
    name: data.name || "Player",
  };
}

export async function registerUser({ email, password, name }) {
  const existing = await findUserByEmail(email);
  if (existing) {
    const error = new Error("An account with this email already exists");
    error.status = 409;
    throw error;
  }

  const { salt, hash } = await hashPassword(password);
  const createdAt = nowIso();
  const ref = usersCol().doc();
  await ref.set({
    email,
    passwordSalt: salt,
    passwordHash: hash,
    name,
    totalScore: 0,
    defaultRange: "month",
    dailyScoreView: "numbers",
    createdAt,
  });

  return { id: ref.id, email, name };
}

export async function loginUser({ email, password }) {
  const user = await findUserByEmail(email);
  if (!user) {
    const error = new Error("Email or password is incorrect");
    error.status = 401;
    throw error;
  }

  const { hash } = await hashPassword(password, user.passwordSalt);
  if (!passwordsMatch(user.passwordHash, hash)) {
    const error = new Error("Email or password is incorrect");
    error.status = 401;
    throw error;
  }

  return { id: user.id, email: user.email, name: user.name || "Player" };
}

async function storeToken({ userId, type, ttlMs }) {
  const token = newToken();
  const createdAtMs = Date.now();
  const record = {
    userId,
    type,
    createdAt: nowIso(createdAtMs),
    expiresAt: nowIso(createdAtMs + ttlMs),
    deletedAt: null,
  };
  await tokensCol().doc(hashToken(token)).set(record);
  return { token, ...record };
}

export async function issueSession(userId) {
  const [access, refresh] = await Promise.all([
    storeToken({ userId, type: "access", ttlMs: ACCESS_TTL_MS }),
    storeToken({ userId, type: "refresh", ttlMs: REFRESH_TTL_MS }),
  ]);

  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    accessExpiresAt: access.expiresAt,
    refreshExpiresAt: refresh.expiresAt,
  };
}

async function readToken(rawToken) {
  if (!rawToken) return null;
  const snap = await tokensCol().doc(hashToken(rawToken)).get();
  if (!snap.exists) return null;
  return { id: snap.id, ref: snap.ref, ...snap.data() };
}

function tokenAgeMs(record) {
  return Date.now() - Date.parse(record.createdAt);
}

function deletedAgeMs(record) {
  return record.deletedAt ? Date.now() - Date.parse(record.deletedAt) : 0;
}

export async function softDeleteToken(rawToken) {
  const record = await readToken(rawToken);
  if (!record || record.deletedAt) return;
  await record.ref.update({ deletedAt: nowIso() });
}

export async function revokeUserTokens(userId) {
  const snap = await tokensCol().where("userId", "==", userId).get();
  const deletedAt = nowIso();
  let batch = firestore.batch();
  let count = 0;
  for (const doc of snap.docs) {
    if (doc.data().deletedAt) continue;
    batch.update(doc.ref, { deletedAt });
    count += 1;
    if (count >= 400) {
      await batch.commit();
      batch = firestore.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

export async function authenticateAccessToken(rawToken) {
  const record = await readToken(rawToken);
  if (!record || record.type !== "access") return null;
  if (tokenAgeMs(record) >= TOKEN_MAX_AGE_MS) {
    await record.ref.delete();
    return null;
  }
  if (record.deletedAt) return null;
  if (Date.parse(record.expiresAt) <= Date.now()) return null;
  return record;
}

export async function rotateRefreshToken(rawToken) {
  const record = await readToken(rawToken);
  if (!record || record.type !== "refresh") {
    const error = new Error("Refresh token is invalid");
    error.status = 401;
    throw error;
  }

  if (tokenAgeMs(record) >= TOKEN_MAX_AGE_MS) {
    await record.ref.delete();
    const error = new Error("Refresh token is invalid");
    error.status = 401;
    throw error;
  }

  if (record.deletedAt) {
    if (deletedAgeMs(record) < DELETED_TOKEN_KEEP_MS) {
      await revokeUserTokens(record.userId);
    }
    const error = new Error("Refresh token is invalid");
    error.status = 401;
    throw error;
  }

  if (Date.parse(record.expiresAt) <= Date.now()) {
    await record.ref.update({ deletedAt: nowIso() });
    const error = new Error("Refresh token expired");
    error.status = 401;
    throw error;
  }

  await record.ref.update({ deletedAt: nowIso() });
  const session = await issueSession(record.userId);
  const user = await getUserById(record.userId);
  return { user, ...session };
}

export function readBearer(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return "";
  return header.slice(7).trim();
}

export async function cleanupTokens() {
  const snap = await tokensCol().get();
  const now = Date.now();
  let batch = firestore.batch();
  let count = 0;
  let removed = 0;

  for (const doc of snap.docs) {
    const data = doc.data();
    const createdAt = Date.parse(data.createdAt);
    const deletedAt = data.deletedAt ? Date.parse(data.deletedAt) : null;
    const tooOld = Number.isFinite(createdAt) && now - createdAt >= TOKEN_MAX_AGE_MS;
    const deletedLongEnough =
      Number.isFinite(deletedAt) && now - deletedAt >= DELETED_TOKEN_KEEP_MS;

    if (!tooOld && !deletedLongEnough) continue;

    batch.delete(doc.ref);
    count += 1;
    removed += 1;
    if (count >= 400) {
      await batch.commit();
      batch = firestore.batch();
      count = 0;
    }
  }

  if (count > 0) await batch.commit();
  return removed;
}

export function startTokenCleanup() {
  const run = () => {
    cleanupTokens().catch((error) => {
      console.error("Token cleanup failed", error);
    });
  };
  run();
  return setInterval(run, 60 * 60 * 1000);
}
