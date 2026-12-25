import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import {
  activityLogsCollection,
  awardPoints,
  claimLegacyData,
  collectDescendantIds,
  createActivity,
  createTodo,
  dailyScoreMap,
  deleteActivityById,
  deleteTodoById,
  ensureDbReady,
  getActivity,
  getDatabaseStats,
  getProfileFields,
  getTodo,
  listActivities,
  listActivityLogsBetween,
  listActivityLogsUpTo,
  listAllTodos,
  listCompletedTodos,
  listCompletedTodosBetween,
  markWelcomeSeen,
  maxSortOrderForParent,
  readLoginStreak,
  recordDailyLogin,
  revokeAllForSource,
  revokeAllForSources,
  revokePoints,
  runWithUser,
  sumScoreEventsBetween,
  todosCollection,
  updateActivityRow,
  updateProfileName,
  updateProfileSettings,
  resetAllData,
} from "./db.js";
import {
  authenticateAccessToken,
  cleanupTokens,
  getUserById,
  issueSession,
  loginUser,
  readBearer,
  registerUser,
  rotateRefreshToken,
  softDeleteToken,
  startTokenCleanup,
  validateCredentials,
} from "./auth.js";
import { firestore } from "./firebase.js";
import {
  addDays,
  isDateKey,
  monthBounds,
  rangeDates,
  toDateKey,
} from "./dates.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

await ensureDbReady();
startTokenCleanup();

function sendAuthError(res, error, fallback) {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? fallback : error.message });
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const parsed = validateCredentials({ ...req.body, requireName: false });
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const user = await registerUser(parsed);
    await claimLegacyData(user.id);
    const session = await issueSession(user.id);
    const fresh = await getUserById(user.id);
    res.status(201).json({ user: fresh, ...session });
  } catch (error) {
    sendAuthError(res, error, "Failed to create account");
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const parsed = validateCredentials(req.body || {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const user = await loginUser(parsed);
    await claimLegacyData(user.id);
    const session = await issueSession(user.id);
    res.json({ user, ...session });
  } catch (error) {
    sendAuthError(res, error, "Failed to log in");
  }
});

app.post("/api/auth/refresh", async (req, res) => {
  try {
    const refreshToken = String(req.body?.refreshToken || "");
    if (!refreshToken) return res.status(400).json({ error: "Refresh token is required" });
    const session = await rotateRefreshToken(refreshToken);
    res.json(session);
  } catch (error) {
    sendAuthError(res, error, "Failed to refresh session");
  }
});

app.get("/api/auth/me", async (req, res) => {
  try {
    const record = await authenticateAccessToken(readBearer(req));
    if (!record) return res.status(401).json({ error: "Not logged in" });
    const user = await getUserById(record.userId);
    if (!user) return res.status(401).json({ error: "Not logged in" });
    res.json({ user, accessExpiresAt: record.expiresAt });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to check session" });
  }
});

app.post("/api/auth/logout", async (req, res) => {
  try {
    const accessToken = readBearer(req);
    const refreshToken = String(req.body?.refreshToken || "");
    await Promise.all([softDeleteToken(accessToken), softDeleteToken(refreshToken)]);
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to log out" });
  }
});

app.use("/api", async (req, res, next) => {
  if (
    req.path === "/health" ||
    req.path === "/auth/register" ||
    req.path === "/auth/login" ||
    req.path === "/auth/refresh" ||
    req.path === "/auth/me" ||
    req.path === "/auth/logout"
  ) {
    return next();
  }

  try {
    const record = await authenticateAccessToken(readBearer(req));
    if (!record) return res.status(401).json({ error: "Not logged in" });
    req.userId = record.userId;
    return runWithUser(record.userId, () => next());
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Failed to check session" });
  }
});

function clientToday(req) {
  const value = req.query.today || req.body?.today;
  return isDateKey(value) ? value : toDateKey();
}

function pointsOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function mapTodo(row) {
  return {
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    notes: row.notes,
    points: row.points,
    completed: Boolean(row.completed),
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    sortOrder: row.sortOrder,
    children: [],
  };
}

function buildTodoTree(rows) {
  const nodes = rows.map(mapTodo);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const roots = [];
  for (const node of nodes) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function levelFromScore(total) {
  const level = Math.floor(total / 100) + 1;
  const intoLevel = total % 100;
  return { level, intoLevel, nextLevelAt: 100 };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/profile", async (req, res) => {
  try {
    const today = clientToday(req);
    const profile = await getProfileFields();
    const { start, end } = monthBounds(today);
    const monthScore = await sumScoreEventsBetween(start, end);
    const todayScore = await sumScoreEventsBetween(today, today);
    const login = await recordDailyLogin(today);

    res.json({
      name: profile.name,
      totalScore: profile.totalScore,
      todayScore,
      monthScore,
      streak: login.streak,
      welcomePending: login.welcomePending,
      ...levelFromScore(profile.totalScore),
      defaultRange: ["day", "week", "month"].includes(profile.defaultRange)
        ? profile.defaultRange
        : "month",
      dailyScoreView: ["bar", "line", "numbers"].includes(profile.dailyScoreView)
        ? profile.dailyScoreView
        : "numbers",
      today,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load profile" });
  }
});

app.post("/api/welcome/seen", async (req, res) => {
  try {
    const today = clientToday(req);
    await markWelcomeSeen(today);
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to save welcome" });
  }
});

app.patch("/api/settings", async (req, res) => {
  try {
    const { defaultRange, dailyScoreView } = req.body || {};
    const result = {};

    if (defaultRange !== undefined) {
      if (!["day", "week", "month"].includes(defaultRange)) {
        return res.status(400).json({ error: "Default period must be Today, 1 week, or 30 days" });
      }
      await updateProfileSettings({ defaultRange });
      result.defaultRange = defaultRange;
    }

    if (dailyScoreView !== undefined) {
      if (!["bar", "line", "numbers"].includes(dailyScoreView)) {
        return res
          .status(400)
          .json({ error: "Daily scores display must be a bar chart, line chart, or numerical" });
      }
      await updateProfileSettings({ dailyScoreView });
      result.dailyScoreView = dailyScoreView;
    }

    if (!Object.keys(result).length) {
      return res.status(400).json({ error: "No settings to update" });
    }
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update settings" });
  }
});

app.get("/api/database", async (_req, res) => {
  try {
    res.json(await getDatabaseStats());
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load database stats" });
  }
});

async function wipeDatabase(req, res, expectedConfirm) {
  try {
    if (String(req.body?.confirm || "") !== expectedConfirm) {
      return res.status(400).json({ error: `Type ${expectedConfirm} to confirm` });
    }
    await resetAllData();
    res.json({ ok: true, ...(await getDatabaseStats()) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update database" });
  }
}

app.post("/api/database/reset", (req, res) => wipeDatabase(req, res, "RESET"));
app.post("/api/database/delete", (req, res) => wipeDatabase(req, res, "DELETE"));

app.patch("/api/profile", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ error: "Name is required" });
    await updateProfileName(name);
    res.json({ name });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update profile" });
  }
});

app.get("/api/todos", async (_req, res) => {
  try {
    const rows = await listAllTodos();
    res.json(buildTodoTree(rows));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load tasks" });
  }
});

app.get("/api/todos/completed", async (req, res) => {
  try {
    const from = isDateKey(req.query.from) ? req.query.from : null;
    const to = isDateKey(req.query.to) ? req.query.to : null;
    if (from && to && from > to) {
      return res.status(400).json({ error: "From date must be on or before to date" });
    }
    res.json(await listCompletedTodos({ from, to }));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load completed todos" });
  }
});

app.post("/api/todos", async (req, res) => {
  try {
    const title = String(req.body?.title || "").trim();
    if (!title) return res.status(400).json({ error: "Title is required" });

    const parentId = req.body?.parentId ?? null;
    if (parentId) {
      const parent = await getTodo(parentId);
      if (!parent) return res.status(404).json({ error: "Parent task not found" });
    }

    const maxOrder = await maxSortOrderForParent(parentId);
    const row = await createTodo({
      parentId,
      title,
      notes: req.body?.notes ? String(req.body.notes) : null,
      points: pointsOrNull(req.body?.points),
      completed: false,
      completedAt: null,
      createdAt: new Date().toISOString(),
      sortOrder: maxOrder + 1,
    });
    res.status(201).json(mapTodo(row));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to create task" });
  }
});

app.patch("/api/todos/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const todo = await getTodo(id);
    if (!todo) return res.status(404).json({ error: "Task not found" });

    const today = clientToday(req);
    const title = req.body?.title !== undefined ? String(req.body.title).trim() : todo.title;
    if (!title) return res.status(400).json({ error: "Title is required" });

    const notes = req.body?.notes !== undefined ? req.body.notes : todo.notes;
    const points = req.body?.points !== undefined ? pointsOrNull(req.body.points) : todo.points;
    const completed =
      req.body?.completed !== undefined ? Boolean(req.body.completed) : Boolean(todo.completed);

    await firestore.runTransaction(async (t) => {
      if (Boolean(todo.completed) !== completed) {
        if (completed) {
          await awardPoints(
            {
              sourceType: "todo",
              sourceId: id,
              date: today,
              points: points || 0,
            },
            t
          );
        } else {
          await revokeAllForSource("todo", id, t);
        }
      }

      t.update(todosCollection().doc(id), {
        title,
        notes: notes || null,
        points,
        completed,
        completedAt: completed ? todo.completedAt || new Date().toISOString() : null,
      });
    });

    const row = await getTodo(id);
    res.json(mapTodo(row));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update task" });
  }
});

app.delete("/api/todos/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const todo = await getTodo(id);
    if (!todo) return res.status(404).json({ error: "Task not found" });

    const ids = await collectDescendantIds(id);
    await firestore.runTransaction(async (t) => {
      await revokeAllForSources("todo", ids, t);
    });
    for (const todoId of ids) {
      await deleteTodoById(todoId);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to delete task" });
  }
});

app.get("/api/activities", async (_req, res) => {
  try {
    res.json(await listActivities());
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load activities" });
  }
});

app.post("/api/activities", async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    if (!name) return res.status(400).json({ error: "Name is required" });
    const row = await createActivity({
      name,
      points: pointsOrNull(req.body?.points),
      createdAt: new Date().toISOString(),
      archived: false,
    });
    res.status(201).json(row);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to create activity" });
  }
});

app.patch("/api/activities/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const activity = await getActivity(id);
    if (!activity) return res.status(404).json({ error: "Activity not found" });
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : activity.name;
    if (!name) return res.status(400).json({ error: "Name is required" });
    const points =
      req.body?.points !== undefined ? pointsOrNull(req.body.points) : activity.points;
    await updateActivityRow(id, { name, points });
    res.json({ id, name, points, createdAt: activity.createdAt });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to update activity" });
  }
});

app.delete("/api/activities/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const activity = await getActivity(id);
    if (!activity) return res.status(404).json({ error: "Activity not found" });
    await firestore.runTransaction(async (t) => {
      await revokeAllForSource("activity", id, t);
    });
    await deleteActivityById(id);
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to delete activity" });
  }
});

app.post("/api/activities/:id/toggle", async (req, res) => {
  try {
    const id = req.params.id;
    const activity = await getActivity(id);
    if (!activity || activity.archived) {
      return res.status(404).json({ error: "Activity not found" });
    }

    const date = isDateKey(req.body?.date) ? req.body.date : clientToday(req);
    const logRef = activityLogsCollection().doc(`${id}_${date}`);

    const result = await firestore.runTransaction(async (t) => {
      const logSnap = await t.get(logRef);
      if (logSnap.exists) {
        await revokePoints({ sourceType: "activity", sourceId: id, date }, t);
        t.delete(logRef);
        return { marked: false, date, points: 0 };
      }
      const points = activity.points || 0;
      t.set(logRef, { activityId: id, date, pointsAwarded: points });
      await awardPoints({ sourceType: "activity", sourceId: id, date, points }, t);
      return { marked: true, date, points };
    });

    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to toggle activity" });
  }
});

function dayNumber(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
}

function streakStats(dateList, today) {
  const dates = [...new Set(dateList)].filter((date) => date <= today).sort();
  const marked = new Set(dates);

  let longest = 0;
  let run = 0;
  let previous = null;
  for (const date of dates) {
    const current = dayNumber(date);
    run = previous !== null && current === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = current;
  }

  const yesterday = addDays(today, -1);
  let cursor = marked.has(today) ? today : marked.has(yesterday) ? yesterday : null;
  let current = 0;
  while (cursor && marked.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    current,
    longest,
    totalDays: dates.length,
    markedToday: marked.has(today),
    lastMarked: dates.length ? dates[dates.length - 1] : null,
  };
}

app.get("/api/streaks", async (req, res) => {
  try {
    const today = clientToday(req);
    const activities = await listActivities();
    const logs = await listActivityLogsUpTo(today);

    const byActivity = new Map(activities.map((activity) => [activity.id, []]));
    for (const log of logs) {
      if (byActivity.has(log.activityId)) byActivity.get(log.activityId).push(log.date);
    }

    const recentDates = rangeDates(today, 30);
    const rows = activities.map((activity) => {
      const dates = byActivity.get(activity.id);
      const marked = new Set(dates);
      return {
        id: activity.id,
        name: activity.name,
        points: activity.points,
        ...streakStats(dates, today),
        recent: recentDates.map((date) => ({ date, marked: marked.has(date) })),
      };
    });

    rows.sort((a, b) => b.current - a.current || b.longest - a.longest || a.name.localeCompare(b.name));

    res.json({
      today,
      overall: await readLoginStreak(today),
      recentDates,
      activities: rows,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load streaks" });
  }
});

app.get("/api/analytics", async (req, res) => {
  try {
    const today = clientToday(req);
    const range = ["day", "week", "month"].includes(req.query.range) ? req.query.range : "month";
    const days = range === "day" ? 1 : range === "week" ? 7 : 30;
    const dates = rangeDates(today, days);
    const start = dates[0];
    const end = dates[dates.length - 1];
    const scores = await dailyScoreMap(start, end);
    const daily = dates.map((date) => ({ date, score: scores[date] || 0 }));
    const periodScore = daily.reduce((sum, item) => sum + item.score, 0);

    const heatmapStart = addDays(today, -364);
    const heatmapScores = await dailyScoreMap(heatmapStart, today);
    const heatmap = rangeDates(today, 365).map((date) => ({
      date,
      score: heatmapScores[date] || 0,
    }));

    const activities = await listActivities();
    const logs = await listActivityLogsBetween(start, end);
    const marked = new Set(logs.map((log) => `${log.activityId}:${log.date}`));

    const grid = activities.map((activity) => ({
      id: activity.id,
      name: activity.name,
      points: activity.points,
      days: dates.map((date) => ({
        date,
        marked: marked.has(`${activity.id}:${date}`),
      })),
    }));

    const { start: monthStart, end: monthEnd } = monthBounds(today);
    const monthScore = await sumScoreEventsBetween(monthStart, monthEnd);
    const completedTodos = await listCompletedTodosBetween(start, end);

    res.json({
      range,
      today,
      dates,
      daily,
      periodScore,
      monthScore,
      todayScore: scores[today] || 0,
      heatmap,
      grid,
      completedTodos,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to load analytics" });
  }
});

if (process.env.NODE_ENV === "production") {
  const clientDist = path.join(__dirname, "..", "client", "dist");
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    res.sendFile(path.join(clientDist, "index.html"), (err) => {
      if (err) next(err);
    });
  });
}

app.listen(PORT, () => {
  console.log(`Push Ur Goal running on http://localhost:${PORT}`);
});