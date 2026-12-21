import db from "./db.js";
import { rangeDates, toDateKey } from "./dates.js";

const today = toDateKey();
const dates = rangeDates(today, 30);
const now = new Date().toISOString();

const additions = [
  ["Meditation", 3],
  ["Running", 6],
  ["Yoga", 4],
  ["Language practice", 5],
  ["System design", 8],
  ["Stretching", 2],
  ["Cycling", 5],
  ["Chess", 3],
  ["Drawing", 4],
  ["Sleep by 11", 4],
];

const insertActivity = db.prepare(
  "INSERT INTO activities (name, points, created_at) VALUES (?, ?, ?)"
);
const insertLog = db.prepare(
  "INSERT OR IGNORE INTO activity_logs (activity_id, date, points_awarded) VALUES (?, ?, ?)"
);
const insertEvent = db.prepare(
  `INSERT INTO score_events (source_type, source_id, date, points, created_at)
   VALUES (?, ?, ?, ?, ?)`
);
const existing = db.prepare("SELECT id FROM activities WHERE name = ? AND archived = 0");

const run = db.transaction(() => {
  const created = [];
  for (const [name, points] of additions) {
    const found = existing.get(name);
    const id = found ? found.id : insertActivity.run(name, points, now).lastInsertRowid;
    let marks = 0;

    for (const date of dates) {
      const probability = 0.25 + Math.random() * 0.6;
      if (Math.random() > probability) continue;

      const already = db
        .prepare("SELECT id FROM activity_logs WHERE activity_id = ? AND date = ?")
        .get(id, date);
      if (already) continue;

      insertLog.run(id, date, points);
      insertEvent.run("activity", id, date, points, `${date}T12:00:00.000Z`);
      marks += 1;
    }

    created.push({ id, name, points, marks });
  }

  const total = db
    .prepare("SELECT COALESCE(SUM(points), 0) AS score FROM score_events")
    .get().score;
  db.prepare("UPDATE profile SET total_score = ? WHERE id = 1").run(total);
  return { created, total };
});

const result = run();
console.log(JSON.stringify({ from: dates[0], to: today, ...result }, null, 2));
db.close();
