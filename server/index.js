import cors from "cors";
import express from "express";
import db, { awardPoints, revokeAllForSource, revokePoints } from "./db.js";
import {
  addDays,
  isDateKey,
  monthBounds,
  rangeDates,
  toDateKey,
} from "./dates.js";

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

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
    parentId: row.parent_id,
    title: row.title,
    notes: row.notes,
    points: row.points,
    completed: Boolean(row.completed),
    completedAt: row.completed_at,
    createdAt: row.created_at,
    sortOrder: row.sort_order,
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

function collectDescendantIds(id) {
  const ids = [id];
  const children = db.prepare("SELECT id FROM todos WHERE parent_id = ?").all(id);
  for (const child of children) {
    ids.push(...collectDescendantIds(child.id));
  }
  return ids;
}

function dailyScoreMap(start, end) {
  const rows = db
    .prepare(
      `SELECT date, COALESCE(SUM(points), 0) AS score
       FROM score_events
       WHERE date >= ? AND date <= ?
       GROUP BY date`
    )
    .all(start, end);
  return Object.fromEntries(rows.map((row) => [row.date, row.score]));
}

function computeStreak(today) {
  const scores = dailyScoreMap(addDays(today, -400), today);
  let cursor = scores[today] > 0 ? today : addDays(today, -1);
  let streak = 0;
  while (scores[cursor] > 0) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function levelFromScore(total) {
  const level = Math.floor(total / 100) + 1;
  const intoLevel = total % 100;
  return { level, intoLevel, nextLevelAt: 100 };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/profile", (req, res) => {
  const today = clientToday(req);
  const profile = db
    .prepare(
      `SELECT name, total_score AS totalScore, default_range AS defaultRange,
              daily_score_view AS dailyScoreView
       FROM profile WHERE id = 1`
    )
    .get();
  const { start, end } = monthBounds(today);
  const monthScore =
    db
      .prepare(
        `SELECT COALESCE(SUM(points), 0) AS score
         FROM score_events WHERE date >= ? AND date <= ?`
      )
      .get(start, end).score || 0;
  const todayScore =
    db
      .prepare("SELECT COALESCE(SUM(points), 0) AS score FROM score_events WHERE date = ?")
      .get(today).score || 0;

  res.json({
    name: profile.name,
    totalScore: profile.totalScore,
    todayScore,
    monthScore,
    streak: computeStreak(today),
    ...levelFromScore(profile.totalScore),
    defaultRange: ["day", "week", "month"].includes(profile.defaultRange)
      ? profile.defaultRange
      : "month",
    dailyScoreView: ["bar", "line", "numbers"].includes(profile.dailyScoreView)
      ? profile.dailyScoreView
      : "numbers",
    today,
  });
});

app.patch("/api/settings", (req, res) => {
  const { defaultRange, dailyScoreView } = req.body || {};
  const result = {};

  if (defaultRange !== undefined) {
    if (!["day", "week", "month"].includes(defaultRange)) {
      return res.status(400).json({ error: "Default period must be Today, 1 week, or 30 days" });
    }
    db.prepare("UPDATE profile SET default_range = ? WHERE id = 1").run(defaultRange);
    result.defaultRange = defaultRange;
  }

  if (dailyScoreView !== undefined) {
    if (!["bar", "line", "numbers"].includes(dailyScoreView)) {
      return res.status(400).json({ error: "Daily scores display must be a bar chart, line chart, or numerical" });
    }
    db.prepare("UPDATE profile SET daily_score_view = ? WHERE id = 1").run(dailyScoreView);
    result.dailyScoreView = dailyScoreView;
  }

  if (!Object.keys(result).length) {
    return res.status(400).json({ error: "No settings to update" });
  }
  res.json(result);
});

app.patch("/api/profile", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Name is required" });
  db.prepare("UPDATE profile SET name = ? WHERE id = 1").run(name);
  res.json({ name });
});

app.get("/api/todos", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM todos ORDER BY sort_order ASC, id ASC")
    .all();
  res.json(buildTodoTree(rows));
});

app.post("/api/todos", (req, res) => {
  const title = String(req.body?.title || "").trim();
  if (!title) return res.status(400).json({ error: "Title is required" });

  const parentId = req.body?.parentId ?? null;
  if (parentId) {
    const parent = db.prepare("SELECT id FROM todos WHERE id = ?").get(parentId);
    if (!parent) return res.status(404).json({ error: "Parent task not found" });
  }

  const maxOrder = db
    .prepare(
      "SELECT COALESCE(MAX(sort_order), -1) AS n FROM todos WHERE parent_id IS ?"
    )
    .get(parentId).n;

  const result = db
    .prepare(
      `INSERT INTO todos (parent_id, title, notes, points, completed, created_at, sort_order)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      parentId,
      title,
      req.body?.notes ? String(req.body.notes) : null,
      pointsOrNull(req.body?.points),
      new Date().toISOString(),
      maxOrder + 1
    );

  const row = db.prepare("SELECT * FROM todos WHERE id = ?").get(result.lastInsertRowid);
  res.status(201).json(mapTodo(row));
});

app.patch("/api/todos/:id", (req, res) => {
  const id = Number(req.params.id);
  const todo = db.prepare("SELECT * FROM todos WHERE id = ?").get(id);
  if (!todo) return res.status(404).json({ error: "Task not found" });

  const today = clientToday(req);
  const title = req.body?.title !== undefined ? String(req.body.title).trim() : todo.title;
  if (!title) return res.status(400).json({ error: "Title is required" });

  const notes = req.body?.notes !== undefined ? req.body.notes : todo.notes;
  const points = req.body?.points !== undefined ? pointsOrNull(req.body.points) : todo.points;
  const completed =
    req.body?.completed !== undefined ? Boolean(req.body.completed) : Boolean(todo.completed);

  const tx = db.transaction(() => {
    if (Boolean(todo.completed) !== completed) {
      if (completed) {
        awardPoints({
          sourceType: "todo",
          sourceId: id,
          date: today,
          points: points || 0,
        });
      } else {
        revokeAllForSource("todo", id);
      }
    }

    db.prepare(
      `UPDATE todos
       SET title = ?, notes = ?, points = ?, completed = ?, completed_at = ?
       WHERE id = ?`
    ).run(
      title,
      notes || null,
      points,
      completed ? 1 : 0,
      completed ? todo.completed_at || new Date().toISOString() : null,
      id
    );
  });

  tx();
  const row = db.prepare("SELECT * FROM todos WHERE id = ?").get(id);
  res.json(mapTodo(row));
});

app.delete("/api/todos/:id", (req, res) => {
  const id = Number(req.params.id);
  const todo = db.prepare("SELECT id FROM todos WHERE id = ?").get(id);
  if (!todo) return res.status(404).json({ error: "Task not found" });

  const ids = collectDescendantIds(id);
  const tx = db.transaction(() => {
    for (const todoId of ids) {
      revokeAllForSource("todo", todoId);
    }
    db.prepare("DELETE FROM todos WHERE id = ?").run(id);
  });
  tx();
  res.json({ ok: true });
});

app.get("/api/activities", (_req, res) => {
  const rows = db
    .prepare("SELECT id, name, points, created_at AS createdAt FROM activities WHERE archived = 0 ORDER BY id ASC")
    .all();
  res.json(rows);
});

app.post("/api/activities", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ error: "Name is required" });
  const result = db
    .prepare("INSERT INTO activities (name, points, created_at) VALUES (?, ?, ?)")
    .run(name, pointsOrNull(req.body?.points), new Date().toISOString());
  const row = db
    .prepare("SELECT id, name, points, created_at AS createdAt FROM activities WHERE id = ?")
    .get(result.lastInsertRowid);
  res.status(201).json(row);
});

app.patch("/api/activities/:id", (req, res) => {
  const id = Number(req.params.id);
  const activity = db.prepare("SELECT * FROM activities WHERE id = ?").get(id);
  if (!activity) return res.status(404).json({ error: "Activity not found" });
  const name = req.body?.name !== undefined ? String(req.body.name).trim() : activity.name;
  if (!name) return res.status(400).json({ error: "Name is required" });
  const points = req.body?.points !== undefined ? pointsOrNull(req.body.points) : activity.points;
  db.prepare("UPDATE activities SET name = ?, points = ? WHERE id = ?").run(name, points, id);
  res.json({ id, name, points, createdAt: activity.created_at });
});

app.delete("/api/activities/:id", (req, res) => {
  const id = Number(req.params.id);
  const activity = db.prepare("SELECT id FROM activities WHERE id = ?").get(id);
  if (!activity) return res.status(404).json({ error: "Activity not found" });
  const tx = db.transaction(() => {
    revokeAllForSource("activity", id);
    db.prepare("DELETE FROM activities WHERE id = ?").run(id);
  });
  tx();
  res.json({ ok: true });
});

app.post("/api/activities/:id/toggle", (req, res) => {
  const id = Number(req.params.id);
  const activity = db.prepare("SELECT * FROM activities WHERE id = ? AND archived = 0").get(id);
  if (!activity) return res.status(404).json({ error: "Activity not found" });

  const date = isDateKey(req.body?.date) ? req.body.date : clientToday(req);
  const existing = db
    .prepare("SELECT * FROM activity_logs WHERE activity_id = ? AND date = ?")
    .get(id, date);

  const tx = db.transaction(() => {
    if (existing) {
      db.prepare("DELETE FROM activity_logs WHERE id = ?").run(existing.id);
      revokePoints({ sourceType: "activity", sourceId: id, date });
      return { marked: false, date, points: 0 };
    }
    const points = activity.points || 0;
    db.prepare(
      "INSERT INTO activity_logs (activity_id, date, points_awarded) VALUES (?, ?, ?)"
    ).run(id, date, points);
    awardPoints({ sourceType: "activity", sourceId: id, date, points });
    return { marked: true, date, points };
  });

  res.json(tx());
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

app.get("/api/streaks", (req, res) => {
  const today = clientToday(req);
  const activities = db
    .prepare("SELECT id, name, points FROM activities WHERE archived = 0 ORDER BY id ASC")
    .all();
  const logs = db
    .prepare(
      `SELECT activity_id AS activityId, date
       FROM activity_logs
       WHERE date <= ?`
    )
    .all(today);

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
    overall: computeStreak(today),
    recentDates,
    activities: rows,
  });
});

app.get("/api/analytics", (req, res) => {
  const today = clientToday(req);
  const range = ["day", "week", "month"].includes(req.query.range) ? req.query.range : "month";
  const days = range === "day" ? 1 : range === "week" ? 7 : 30;
  const dates = rangeDates(today, days);
  const start = dates[0];
  const end = dates[dates.length - 1];
  const scores = dailyScoreMap(start, end);
  const daily = dates.map((date) => ({ date, score: scores[date] || 0 }));
  const periodScore = daily.reduce((sum, item) => sum + item.score, 0);

  const heatmapStart = addDays(today, -364);
  const heatmapScores = dailyScoreMap(heatmapStart, today);
  const heatmap = rangeDates(today, 365).map((date) => ({
    date,
    score: heatmapScores[date] || 0,
  }));

  const activities = db
    .prepare("SELECT id, name, points FROM activities WHERE archived = 0 ORDER BY id ASC")
    .all();
  const logs = db
    .prepare(
      `SELECT activity_id AS activityId, date
       FROM activity_logs
       WHERE date >= ? AND date <= ?`
    )
    .all(start, end);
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
  const monthScore =
    db
      .prepare(
        `SELECT COALESCE(SUM(points), 0) AS score
         FROM score_events WHERE date >= ? AND date <= ?`
      )
      .get(monthStart, monthEnd).score || 0;

  const completedTodos = db
    .prepare(
      `SELECT id, title, points, completed_at AS completedAt
       FROM todos
       WHERE completed = 1 AND substr(completed_at, 1, 10) >= ? AND substr(completed_at, 1, 10) <= ?
       ORDER BY completed_at DESC`
    )
    .all(start, end);

  res.json({
    range,
    today,
    dates,
    daily,
    periodScore,
    monthScore,
    todayScore: dailyScoreMap(today, today)[today] || 0,
    heatmap,
    grid,
    completedTodos,
  });
});

app.listen(PORT, () => {
  console.log(`Push Ur Goal API running on http://localhost:${PORT}`);
});
