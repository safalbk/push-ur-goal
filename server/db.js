import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { addDays, toDateKey } from "./dates.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(path.join(dataDir, "push-ur-goal.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL DEFAULT 'Player',
    total_score INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS todos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER REFERENCES todos(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    notes TEXT,
    points INTEGER,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    created_at TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    points INTEGER,
    created_at TEXT NOT NULL,
    archived INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    UNIQUE(activity_id, date)
  );

  CREATE TABLE IF NOT EXISTS score_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_type TEXT NOT NULL,
    source_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    points INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_todos_parent ON todos(parent_id);
  CREATE INDEX IF NOT EXISTS idx_logs_date ON activity_logs(date);
  CREATE INDEX IF NOT EXISTS idx_events_date ON score_events(date);
`);

const profileColumns = db.prepare("PRAGMA table_info(profile)").all();
if (!profileColumns.some((column) => column.name === "default_range")) {
  db.exec("ALTER TABLE profile ADD COLUMN default_range TEXT NOT NULL DEFAULT 'month'");
}
if (!profileColumns.some((column) => column.name === "daily_score_view")) {
  db.exec("ALTER TABLE profile ADD COLUMN daily_score_view TEXT NOT NULL DEFAULT 'numbers'");
}

const profile = db.prepare("SELECT id FROM profile WHERE id = 1").get();
if (!profile) {
  db.prepare(
    "INSERT INTO profile (id, name, total_score, created_at) VALUES (1, ?, 0, ?)"
  ).run("Player", new Date().toISOString());
}

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function seedIfEmpty() {
  const seeded = db.prepare("SELECT value FROM app_meta WHERE key = 'initialized'").get();
  if (seeded) return;

  const todoCount = db.prepare("SELECT COUNT(*) AS n FROM todos").get().n;
  const activityCount = db.prepare("SELECT COUNT(*) AS n FROM activities").get().n;
  if (todoCount > 0 || activityCount > 0) {
    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initialized', '1')").run();
    return;
  }

  const now = new Date().toISOString();
  const today = toDateKey();

  const insertActivity = db.prepare(
    "INSERT INTO activities (name, points, created_at) VALUES (?, ?, ?)"
  );
  const activities = [
    ["LeetCode", 10],
    ["Push ups", 5],
    ["Reading", 4],
    ["Deep work", 8],
    ["Walk", 3],
  ];
  const activityIds = activities.map(([name, points]) =>
    insertActivity.run(name, points, now).lastInsertRowid
  );

  const insertTodo = db.prepare(
    `INSERT INTO todos (parent_id, title, notes, points, completed, completed_at, created_at, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const ship = insertTodo.run(null, "Ship weekly goals", "Parent goal with nested work", 15, 0, null, now, 0).lastInsertRowid;
  const study = insertTodo.run(ship, "Study session", null, 8, 0, null, now, 0).lastInsertRowid;
  insertTodo.run(study, "Review arrays", null, 3, 0, null, now, 0);
  insertTodo.run(study, "Solve 2 problems", null, 5, 0, null, now, 1);
  insertTodo.run(ship, "Write recap notes", null, 4, 0, null, now, 1);
  insertTodo.run(null, "Plan tomorrow", null, 2, 0, null, now, 1);

  const insertLog = db.prepare(
    "INSERT INTO activity_logs (activity_id, date, points_awarded) VALUES (?, ?, ?)"
  );
  const insertEvent = db.prepare(
    `INSERT INTO score_events (source_type, source_id, date, points, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );

  let total = 0;
  for (let i = 34; i >= 1; i -= 1) {
    const date = addDays(today, -i);
    activityIds.forEach((activityId, index) => {
      const shouldMark = (i + index) % 3 !== 0;
      if (!shouldMark) return;
      const points = activities[index][1];
      insertLog.run(activityId, date, points);
      insertEvent.run("activity", activityId, date, points, now);
      total += points;
    });
  }

  db.prepare("UPDATE profile SET total_score = ? WHERE id = 1").run(total);
  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initialized', '1')").run();
}

seedIfEmpty();

export function awardPoints({ sourceType, sourceId, date, points }) {
  const amount = Number(points) || 0;
  if (amount === 0) return 0;
  db.prepare(
    `INSERT INTO score_events (source_type, source_id, date, points, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(sourceType, sourceId, date, amount, new Date().toISOString());
  db.prepare("UPDATE profile SET total_score = total_score + ? WHERE id = 1").run(amount);
  return amount;
}

export function revokePoints({ sourceType, sourceId, date }) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(points), 0) AS points
       FROM score_events
       WHERE source_type = ? AND source_id = ? AND date = ?`
    )
    .get(sourceType, sourceId, date);
  const amount = row?.points || 0;
  db.prepare(
    "DELETE FROM score_events WHERE source_type = ? AND source_id = ? AND date = ?"
  ).run(sourceType, sourceId, date);
  if (amount !== 0) {
    db.prepare("UPDATE profile SET total_score = MAX(0, total_score - ?) WHERE id = 1").run(amount);
  }
  return amount;
}

export function revokeAllForSource(sourceType, sourceId) {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(points), 0) AS points
       FROM score_events
       WHERE source_type = ? AND source_id = ?`
    )
    .get(sourceType, sourceId);
  const amount = row?.points || 0;
  db.prepare("DELETE FROM score_events WHERE source_type = ? AND source_id = ?").run(
    sourceType,
    sourceId
  );
  if (amount !== 0) {
    db.prepare("UPDATE profile SET total_score = MAX(0, total_score - ?) WHERE id = 1").run(amount);
  }
  return amount;
}

export default db;
