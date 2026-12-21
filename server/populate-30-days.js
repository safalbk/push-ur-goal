import db from "./db.js";
import { addDays, rangeDates, toDateKey } from "./dates.js";

const today = toDateKey();
const dates = rangeDates(today, 30);
const start = dates[0];
const now = new Date().toISOString();

const activities = db
  .prepare("SELECT id, name, points FROM activities WHERE archived = 0 ORDER BY id")
  .all();

const insertTodo = db.prepare(
  `INSERT INTO todos (parent_id, title, notes, points, completed, completed_at, created_at, sort_order)
   VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
);
const insertLog = db.prepare(
  "INSERT OR IGNORE INTO activity_logs (activity_id, date, points_awarded) VALUES (?, ?, ?)"
);
const insertEvent = db.prepare(
  `INSERT INTO score_events (source_type, source_id, date, points, created_at)
   VALUES (?, ?, ?, ?, ?)`
);

const extraTasks = [
  ["Finish array practice", 6],
  ["Morning stretch", 3],
  ["Read 20 pages", 4],
  ["Inbox cleanup", 2],
  ["Review notes", 5],
  ["Evening walk", 3],
  ["Solve graph problem", 8],
  ["Plan next sprint", 5],
  ["Water plants", 1],
  ["Meditate", 2],
  ["Write journal entry", 3],
  ["Fix bug in tracker", 7],
];

function chance(probability) {
  return Math.random() < probability;
}

const populate = db.transaction(() => {
  db.prepare(
    "DELETE FROM activity_logs WHERE date >= ? AND date <= ?"
  ).run(start, today);

  db.prepare(
    `DELETE FROM score_events
     WHERE source_type = 'activity' AND date >= ? AND date <= ?`
  ).run(start, today);

  db.prepare(
    `DELETE FROM score_events
     WHERE source_type = 'todo'
       AND source_id IN (SELECT id FROM todos WHERE notes = 'Random completed task from the last 30 days')`
  ).run();
  db.prepare("DELETE FROM todos WHERE notes = 'Random completed task from the last 30 days'").run();

  let marks = 0;
  for (const [dayIndex, date] of dates.entries()) {
    // Vary the day's intensity so the heatmap has dim, medium, and bright days.
    const intensity = [0.15, 0.35, 0.55, 0.75, 0.95][Math.floor(Math.random() * 5)];
    for (const activity of activities) {
      if (!chance(intensity)) continue;
      const points = activity.points || 0;
      insertLog.run(activity.id, date, points);
      if (points > 0) {
        insertEvent.run("activity", activity.id, date, points, `${date}T12:00:00.000Z`);
      }
      marks += 1;
    }

    const taskCount = Math.floor(Math.random() * 3);
    for (let n = 0; n < taskCount; n += 1) {
      const [title, points] = extraTasks[Math.floor(Math.random() * extraTasks.length)];
      const completedAt = `${date}T18:00:00.000Z`;
      const result = insertTodo.run(
        null,
        title,
        "Random completed task from the last 30 days",
        points,
        completedAt,
        `${addDays(date, -dayIndex % 3)}T09:00:00.000Z`,
        20 + dayIndex
      );
      insertEvent.run("todo", result.lastInsertRowid, date, points, completedAt);
    }
  }

  const total = db
    .prepare("SELECT COALESCE(SUM(points), 0) AS score FROM score_events")
    .get().score;
  db.prepare("UPDATE profile SET total_score = ? WHERE id = 1").run(total);

  return { marks, total, now };
});

const result = populate();
const daily = db
  .prepare(
    `SELECT date, SUM(points) AS score
     FROM score_events
     WHERE date >= ? AND date <= ?
     GROUP BY date
     ORDER BY date`
  )
  .all(start, today);

console.log(
  JSON.stringify(
    {
      from: start,
      to: today,
      activityMarks: result.marks,
      totalScore: result.total,
      daysWithScore: daily.length,
      daily,
    },
    null,
    2
  )
);
db.close();
