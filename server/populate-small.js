import db from "./db.js";
import { addDays, toDateKey } from "./dates.js";

const today = toDateKey();
const now = new Date().toISOString();

const populate = db.transaction(() => {
  const insertActivity = db.prepare(
    "INSERT INTO activities (name, points, created_at) VALUES (?, ?, ?)"
  );
  const findActivity = db.prepare(
    "SELECT id, name, points FROM activities WHERE lower(name) = lower(?) AND archived = 0"
  );

  function ensureActivity(name, points) {
    const existing = findActivity.get(name);
    if (existing) return existing;
    const result = insertActivity.run(name, points, now);
    return { id: result.lastInsertRowid, name, points };
  }

  const pushUps = findActivity.get("push up") || ensureActivity("Push ups", 5);
  const leetcode = ensureActivity("LeetCode", 10);
  const reading = ensureActivity("Reading", 4);

  const insertTodo = db.prepare(
    `INSERT INTO todos (parent_id, title, notes, points, completed, completed_at, created_at, sort_order)
     VALUES (?, ?, 'Small sample', ?, ?, ?, ?, ?)`
  );
  const findTodo = db.prepare("SELECT id FROM todos WHERE title = ? AND notes = 'Small sample'");

  function ensureTodo(parentId, title, points, completed, completedDate, sortOrder) {
    const existing = findTodo.get(title);
    if (existing) return existing.id;
    return insertTodo.run(
      parentId,
      title,
      points,
      completed ? 1 : 0,
      completed ? `${completedDate}T18:00:00.000Z` : null,
      now,
      sortOrder
    ).lastInsertRowid;
  }

  const weekly = ensureTodo(null, "Weekly goals", 10, false, null, 0);
  const practice = ensureTodo(weekly, "Practice problems", 6, false, null, 0);
  const arrays = ensureTodo(practice, "Solve array problems", 5, true, addDays(today, -2), 0);
  ensureTodo(practice, "Review solutions", 3, false, null, 1);
  const recap = ensureTodo(weekly, "Write recap notes", 4, true, addDays(today, -1), 1);
  ensureTodo(null, "Plan tomorrow", 2, false, null, 1);

  const insertEvent = db.prepare(
    `INSERT INTO score_events (source_type, source_id, date, points, created_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  const hasEvent = db.prepare(
    "SELECT id FROM score_events WHERE source_type = ? AND source_id = ?"
  );

  for (const [todoId, date, points] of [
    [arrays, addDays(today, -2), 5],
    [recap, addDays(today, -1), 4],
  ]) {
    if (!hasEvent.get("todo", todoId)) {
      insertEvent.run("todo", todoId, date, points, `${date}T18:00:00.000Z`);
    }
  }

  const insertLog = db.prepare(
    "INSERT OR IGNORE INTO activity_logs (activity_id, date, points_awarded) VALUES (?, ?, ?)"
  );
  const hasLogEvent = db.prepare(
    `SELECT id FROM score_events
     WHERE source_type = 'activity' AND source_id = ? AND date = ?`
  );

  // offsets from today, covering the last 7 days
  const schedule = [
    [pushUps, [-6, -4, -3, -1]],
    [leetcode, [-5, -3, -2, 0]],
    [reading, [-6, -5, -2, -1]],
  ];

  for (const [activity, offsets] of schedule) {
    for (const offset of offsets) {
      const date = addDays(today, offset);
      const inserted = insertLog.run(activity.id, date, activity.points || 0);
      if (inserted.changes > 0 && (activity.points || 0) > 0 && !hasLogEvent.get(activity.id, date)) {
        insertEvent.run("activity", activity.id, date, activity.points, `${date}T12:00:00.000Z`);
      }
    }
  }

  const total = db.prepare("SELECT COALESCE(SUM(points), 0) AS score FROM score_events").get().score;
  db.prepare("UPDATE profile SET total_score = ? WHERE id = 1").run(total);
});

populate();

console.log(JSON.stringify({
  profile: db.prepare("SELECT name, total_score FROM profile WHERE id = 1").get(),
  activities: db.prepare("SELECT id, name, points FROM activities WHERE archived = 0 ORDER BY id").all(),
  todos: db.prepare("SELECT id, parent_id, title, points, completed FROM todos ORDER BY id").all(),
  logs: db.prepare(
    `SELECT activities.name, activity_logs.date, activity_logs.points_awarded
     FROM activity_logs JOIN activities ON activities.id = activity_logs.activity_id
     ORDER BY activity_logs.date, activities.id`
  ).all(),
  daily: db.prepare(
    "SELECT date, SUM(points) AS score FROM score_events GROUP BY date ORDER BY date"
  ).all(),
}, null, 2));

db.close();
