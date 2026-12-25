import { AsyncLocalStorage } from "node:async_hooks";
import { FieldValue, firestore } from "./firebase.js";
import { addDays, toDateKey } from "./dates.js";

const userScope = new AsyncLocalStorage();

export function runWithUser(userId, fn) {
  return userScope.run({ userId }, fn);
}

export function currentUserId() {
  const userId = userScope.getStore()?.userId;
  if (!userId) throw new Error("Missing authenticated user");
  return userId;
}

const userRef = () => firestore.collection("users").doc(currentUserId());
const profileRef = () => userRef();
const metaRef = () => firestore.collection("meta").doc("app");
const todosCol = () => userRef().collection("todos");
const activitiesCol = () => userRef().collection("activities");
const activityLogsCol = () => userRef().collection("activityLogs");
const scoreEventsCol = () => userRef().collection("scoreEvents");

export const todosCollection = todosCol;
export const activityLogsCollection = activityLogsCol;

const legacyProfileRef = () => firestore.collection("profile").doc("default");
const legacyTodosCol = () => firestore.collection("todos");
const legacyActivitiesCol = () => firestore.collection("activities");
const legacyActivityLogsCol = () => firestore.collection("activityLogs");
const legacyScoreEventsCol = () => firestore.collection("scoreEvents");

function mapTodoDoc(id, data) {
  return {
    id,
    parentId: data.parentId ?? null,
    title: data.title,
    notes: data.notes ?? null,
    points: data.points ?? null,
    completed: Boolean(data.completed),
    completedAt: data.completedAt ?? null,
    createdAt: data.createdAt,
    sortOrder: data.sortOrder ?? 0,
  };
}

function rowFromTodoSnap(doc) {
  return mapTodoDoc(doc.id, doc.data());
}

async function getProfileDoc() {
  const snap = await profileRef().get();
  if (snap.exists) return snap;
  const createdAt = new Date().toISOString();
  const seed = {
    name: "Player",
    totalScore: 0,
    defaultRange: "month",
    dailyScoreView: "numbers",
    createdAt,
  };
  await profileRef().set(seed, { merge: true });
  return profileRef().get();
}

async function copyCollection(fromCol, toCol) {
  const snap = await fromCol.get();
  let batch = firestore.batch();
  let count = 0;
  for (const doc of snap.docs) {
    batch.set(toCol.doc(doc.id), doc.data());
    count += 1;
    if (count >= 400) {
      await batch.commit();
      batch = firestore.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

export async function claimLegacyData(userId) {
  const meta = await metaRef().get();
  if (meta.exists && meta.data().legacyClaimedBy) return false;

  const claimed = await firestore.runTransaction(async (t) => {
    const metaSnap = await t.get(metaRef());
    if (metaSnap.exists && metaSnap.data().legacyClaimedBy) return false;
    t.set(
      metaRef(),
      { initialized: true, legacyClaimedBy: userId, claimedAt: new Date().toISOString() },
      { merge: true }
    );
    return true;
  });
  if (!claimed) return false;

  const userDoc = firestore.collection("users").doc(userId);
  const [legacyProfile, existingTodos] = await Promise.all([
    legacyProfileRef().get(),
    userDoc.collection("todos").limit(1).get(),
  ]);

  if (legacyProfile.exists) {
    const data = legacyProfile.data();
    await userDoc.set(
      {
        name: data.name || "Player",
        totalScore: data.totalScore || 0,
        defaultRange: data.defaultRange || "month",
        dailyScoreView: data.dailyScoreView || "numbers",
      },
      { merge: true }
    );
  }

  if (existingTodos.empty) {
    await copyCollection(legacyTodosCol(), userDoc.collection("todos"));
    await copyCollection(legacyActivitiesCol(), userDoc.collection("activities"));
    await copyCollection(legacyActivityLogsCol(), userDoc.collection("activityLogs"));
    await copyCollection(legacyScoreEventsCol(), userDoc.collection("scoreEvents"));
  }

  return true;
}

async function seedIfEmpty() {
  const meta = await metaRef().get();
  if (meta.exists && meta.data().initialized) return;

  const [todoSnap, activitySnap] = await Promise.all([
    todosCol().limit(1).get(),
    activitiesCol().limit(1).get(),
  ]);
  if (!todoSnap.empty || !activitySnap.empty) {
    await metaRef().set({ initialized: true });
    return;
  }

  const now = new Date().toISOString();
  const today = toDateKey();
  const batch = firestore.batch();

  const activityDefs = [
    ["LeetCode", 10],
    ["Push ups", 5],
    ["Reading", 4],
    ["Deep work", 8],
    ["Walk", 3],
  ];
  const activityIds = [];
  for (const [name, points] of activityDefs) {
    const ref = activitiesCol().doc();
    activityIds.push(ref.id);
    batch.set(ref, { name, points, createdAt: now, archived: false });
  }

  const shipRef = todosCol().doc();
  const studyRef = todosCol().doc();
  batch.set(shipRef, {
    parentId: null,
    title: "Ship weekly goals",
    notes: "Parent goal with nested work",
    points: 15,
    completed: false,
    completedAt: null,
    createdAt: now,
    sortOrder: 0,
  });
  batch.set(studyRef, {
    parentId: shipRef.id,
    title: "Study session",
    notes: null,
    points: 8,
    completed: false,
    completedAt: null,
    createdAt: now,
    sortOrder: 0,
  });
  const childTodos = [
    [studyRef.id, "Review arrays", 3, 0],
    [studyRef.id, "Solve 2 problems", 5, 1],
    [shipRef.id, "Write recap notes", 4, 1],
    [null, "Plan tomorrow", 2, 1],
  ];
  for (const [parentId, title, points, sortOrder] of childTodos) {
    const ref = todosCol().doc();
    batch.set(ref, {
      parentId,
      title,
      notes: null,
      points,
      completed: false,
      completedAt: null,
      createdAt: now,
      sortOrder,
    });
  }

  let total = 0;
  for (let i = 34; i >= 1; i -= 1) {
    const date = addDays(today, -i);
    activityIds.forEach((activityId, index) => {
      const shouldMark = (i + index) % 3 !== 0;
      if (!shouldMark) return;
      const points = activityDefs[index][1];
      const logRef = activityLogsCol().doc(`${activityId}_${date}`);
      batch.set(logRef, { activityId, date, pointsAwarded: points });
      const eventRef = scoreEventsCol().doc();
      batch.set(eventRef, {
        sourceType: "activity",
        sourceId: activityId,
        date,
        points,
        createdAt: now,
      });
      total += points;
    });
  }

  batch.set(profileRef(), {
    name: "Player",
    totalScore: total,
    defaultRange: "month",
    dailyScoreView: "numbers",
    createdAt: now,
  });
  batch.set(metaRef(), { initialized: true });
  await batch.commit();
}

let readyPromise = null;

export function ensureDbReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const meta = await metaRef().get();
      if (!meta.exists) {
        await metaRef().set({ initialized: true });
      }
    })();
  }
  return readyPromise;
}

export async function awardPoints({ sourceType, sourceId, date, points }, transaction) {
  const amount = Number(points) || 0;
  if (amount === 0) return 0;
  const createdAt = new Date().toISOString();
  const eventRef = scoreEventsCol().doc();
  const pRef = profileRef();

  const apply = async (t) => {
    t.set(eventRef, { sourceType, sourceId: String(sourceId), date, points: amount, createdAt });
    t.update(pRef, { totalScore: FieldValue.increment(amount) });
  };

  if (transaction) {
    await apply(transaction);
  } else {
    await firestore.runTransaction(apply);
  }
  return amount;
}

async function revokeEventDocs(t, docs) {
  const pRef = profileRef();
  const profileSnap = await t.get(pRef);
  let amount = 0;
  for (const doc of docs) {
    amount += doc.data().points || 0;
  }
  for (const doc of docs) {
    t.delete(doc.ref);
  }
  if (amount !== 0) {
    const current = profileSnap.data()?.totalScore || 0;
    t.update(pRef, { totalScore: Math.max(0, current - amount) });
  }
  return amount;
}

export async function revokePoints({ sourceType, sourceId, date }, transaction) {
  const q = scoreEventsCol()
    .where("sourceType", "==", sourceType)
    .where("sourceId", "==", String(sourceId))
    .where("date", "==", date);

  const run = async (t) => {
    const snap = await t.get(q);
    return revokeEventDocs(t, snap.docs);
  };

  if (transaction) {
    return run(transaction);
  }
  return firestore.runTransaction(run);
}

export async function revokeAllForSource(sourceType, sourceId, transaction) {
  return revokeAllForSources(sourceType, [sourceId], transaction);
}

export async function revokeAllForSources(sourceType, sourceIds, transaction) {
  const run = async (t) => {
    const snaps = [];
    for (const sourceId of sourceIds) {
      snaps.push(
        await t.get(
          scoreEventsCol()
            .where("sourceType", "==", sourceType)
            .where("sourceId", "==", String(sourceId))
        )
      );
    }
    const docs = snaps.flatMap((snap) => snap.docs);
    return revokeEventDocs(t, docs);
  };

  if (transaction) {
    return run(transaction);
  }
  return firestore.runTransaction(run);
}

export async function getProfileFields() {
  const snap = await getProfileDoc();
  const data = snap.data();
  return {
    name: data.name || "Player",
    totalScore: data.totalScore || 0,
    defaultRange: data.defaultRange,
    dailyScoreView: data.dailyScoreView,
    lastLoginDate: data.lastLoginDate || null,
    loginStreak: Number(data.loginStreak) || 0,
    welcomeDate: data.welcomeDate || null,
  };
}

export function currentLoginStreak(profile, today) {
  const lastLoginDate = profile?.lastLoginDate || null;
  const streak = Number(profile?.loginStreak) || 0;
  if (!lastLoginDate || streak <= 0) return 0;
  if (lastLoginDate === today || lastLoginDate === addDays(today, -1)) return streak;
  return 0;
}

export async function readLoginStreak(today) {
  return currentLoginStreak(await getProfileFields(), today);
}

export async function recordDailyLogin(today) {
  await getProfileDoc();
  const yesterday = addDays(today, -1);

  return firestore.runTransaction(async (t) => {
    const snap = await t.get(profileRef());
    const data = snap.exists ? snap.data() : {};
    const lastLoginDate = data.lastLoginDate || null;
    const currentStreak = Number(data.loginStreak) || 0;
    const welcomeDate = data.welcomeDate || null;

    if (lastLoginDate === today) {
      return {
        streak: currentStreak || 1,
        welcomePending: welcomeDate !== today,
      };
    }

    const streak = lastLoginDate === yesterday ? currentStreak + 1 : 1;
    t.set(
      profileRef(),
      {
        lastLoginDate: today,
        loginStreak: streak,
      },
      { merge: true }
    );
    return { streak, welcomePending: true };
  });
}

export async function markWelcomeSeen(today) {
  await getProfileDoc();
  await profileRef().set({ welcomeDate: today }, { merge: true });
}

export async function updateProfileName(name) {
  await profileRef().update({ name });
}

export async function updateProfileSettings(patch) {
  await profileRef().update(patch);
}

export async function sumScoreEventsBetween(start, end) {
  const snap = await scoreEventsCol()
    .where("date", ">=", start)
    .where("date", "<=", end)
    .get();
  return snap.docs.reduce((sum, doc) => sum + (doc.data().points || 0), 0);
}

export async function dailyScoreMap(start, end) {
  const snap = await scoreEventsCol()
    .where("date", ">=", start)
    .where("date", "<=", end)
    .get();
  const map = {};
  for (const doc of snap.docs) {
    const { date, points } = doc.data();
    map[date] = (map[date] || 0) + (points || 0);
  }
  return map;
}

export async function listAllTodos() {
  const snap = await todosCol().get();
  return snap.docs
    .map(rowFromTodoSnap)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export async function getTodo(id) {
  const snap = await todosCol().doc(id).get();
  if (!snap.exists) return null;
  return rowFromTodoSnap(snap);
}

export async function collectDescendantIds(id) {
  const snap = await todosCol().get();
  const byParent = new Map();
  for (const doc of snap.docs) {
    const parentId = doc.data().parentId ?? null;
    if (!byParent.has(parentId)) byParent.set(parentId, []);
    byParent.get(parentId).push(doc.id);
  }
  const ids = [];
  const walk = (nodeId) => {
    ids.push(nodeId);
    for (const childId of byParent.get(nodeId) || []) walk(childId);
  };
  walk(id);
  return ids;
}

export async function maxSortOrderForParent(parentId) {
  const snap = await todosCol().where("parentId", "==", parentId).get();
  let max = -1;
  for (const doc of snap.docs) {
    const order = doc.data().sortOrder ?? 0;
    if (order > max) max = order;
  }
  return max;
}

export async function createTodo(payload) {
  const ref = todosCol().doc();
  await ref.set(payload);
  const snap = await ref.get();
  return rowFromTodoSnap(snap);
}

export async function updateTodoRow(id, data) {
  await todosCol().doc(id).update(data);
}

export async function deleteTodoById(id) {
  await todosCol().doc(id).delete();
}

export async function listActivities() {
  const snap = await activitiesCol().where("archived", "==", false).get();
  return snap.docs.map((doc) => ({
    id: doc.id,
    name: doc.data().name,
    points: doc.data().points ?? null,
    createdAt: doc.data().createdAt,
  }));
}

export async function getActivity(id) {
  const snap = await activitiesCol().doc(id).get();
  if (!snap.exists) return null;
  const data = snap.data();
  return { id: snap.id, ...data };
}

export async function createActivity(payload) {
  const ref = activitiesCol().doc();
  await ref.set(payload);
  const snap = await ref.get();
  const data = snap.data();
  return { id: snap.id, name: data.name, points: data.points ?? null, createdAt: data.createdAt };
}

export async function updateActivityRow(id, data) {
  await activitiesCol().doc(id).update(data);
}

export async function deleteActivityById(id) {
  const logs = await activityLogsCol().where("activityId", "==", id).get();
  const batch = firestore.batch();
  logs.docs.forEach((doc) => batch.delete(doc.ref));
  batch.delete(activitiesCol().doc(id));
  await batch.commit();
}

export async function getActivityLog(activityId, date) {
  const snap = await activityLogsCol().doc(`${activityId}_${date}`).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

export async function setActivityLog(activityId, date, pointsAwarded) {
  const ref = activityLogsCol().doc(`${activityId}_${date}`);
  await ref.set({ activityId, date, pointsAwarded });
}

export async function deleteActivityLog(activityId, date) {
  await activityLogsCol().doc(`${activityId}_${date}`).delete();
}

export async function listActivityLogsUpTo(date) {
  const snap = await activityLogsCol().where("date", "<=", date).get();
  return snap.docs.map((doc) => ({
    activityId: doc.data().activityId,
    date: doc.data().date,
  }));
}

export async function listActivityLogsBetween(start, end) {
  const snap = await activityLogsCol()
    .where("date", ">=", start)
    .where("date", "<=", end)
    .get();
  return snap.docs.map((doc) => ({
    activityId: doc.data().activityId,
    date: doc.data().date,
  }));
}

function completedDay(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return toDateKey(date);
}

export async function listCompletedTodos({ from, to } = {}) {
  const snap = await todosCol().where("completed", "==", true).get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title,
        points: data.points ?? null,
        createdAt: data.createdAt ?? null,
        completedAt: data.completedAt ?? null,
        day: completedDay(data.completedAt),
      };
    })
    .filter((row) => {
      if (!row.day) return false;
      if (from && row.day < from) return false;
      if (to && row.day > to) return false;
      return true;
    })
    .sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
}

export async function listCompletedTodosBetween(start, end) {
  return listCompletedTodos({ from: start, to: end });
}

async function deleteCollection(col) {
  const snap = await col.get();
  let batch = firestore.batch();
  let count = 0;
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    count += 1;
    if (count >= 400) {
      await batch.commit();
      batch = firestore.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

export async function getDatabaseStats() {
  const [todos, activities, activityLogs, scoreEvents, profile] = await Promise.all([
    todosCol().get(),
    activitiesCol().get(),
    activityLogsCol().get(),
    scoreEventsCol().get(),
    getProfileFields(),
  ]);
  return {
    todos: todos.size,
    activities: activities.size,
    activityLogs: activityLogs.size,
    scoreEvents: scoreEvents.size,
    totalScore: profile.totalScore || 0,
  };
}

export async function resetAllData() {
  await deleteCollection(activityLogsCol());
  await deleteCollection(scoreEventsCol());
  await deleteCollection(todosCol());
  await deleteCollection(activitiesCol());
  await profileRef().set(
    {
      name: "Player",
      totalScore: 0,
      defaultRange: "month",
      dailyScoreView: "numbers",
    },
    { merge: true }
  );
}

export async function resetEveryUserData() {
  await deleteCollection(legacyActivityLogsCol());
  await deleteCollection(legacyScoreEventsCol());
  await deleteCollection(legacyTodosCol());
  await deleteCollection(legacyActivitiesCol());
  await legacyProfileRef().set({
    name: "Player",
    totalScore: 0,
    defaultRange: "month",
    dailyScoreView: "numbers",
    createdAt: new Date().toISOString(),
  });

  const users = await firestore.collection("users").get();
  for (const user of users.docs) {
    await runWithUser(user.id, () => resetAllData());
  }
}