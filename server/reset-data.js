import db from "./db.js";

const reset = db.transaction(() => {
  db.prepare("DELETE FROM activity_logs").run();
  db.prepare("DELETE FROM score_events").run();
  db.prepare("DELETE FROM todos").run();
  db.prepare("DELETE FROM activities").run();
  db.prepare(
    `UPDATE profile
     SET name = 'Player',
         total_score = 0,
         default_range = 'month',
         daily_score_view = 'numbers'
     WHERE id = 1`
  ).run();
  db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('initialized', '1')").run();

  for (const table of ["todos", "activities", "activity_logs", "score_events"]) {
    db.prepare("DELETE FROM sqlite_sequence WHERE name = ?").run(table);
  }
});

reset();

console.log(
  JSON.stringify(
    {
      profile: db.prepare("SELECT name, total_score, default_range, daily_score_view FROM profile WHERE id = 1").get(),
      todos: db.prepare("SELECT COUNT(*) AS n FROM todos").get().n,
      activities: db.prepare("SELECT COUNT(*) AS n FROM activities").get().n,
      activityLogs: db.prepare("SELECT COUNT(*) AS n FROM activity_logs").get().n,
      scoreEvents: db.prepare("SELECT COUNT(*) AS n FROM score_events").get().n,
    },
    null,
    2
  )
);

db.close();
