import db from "./db.js";

const note = "Random completed task from the last 30 days";
const samples = db
  .prepare("SELECT id FROM todos WHERE notes = ? AND parent_id IS NULL ORDER BY completed_at, id")
  .all(note);

if (samples.length) {
  const tx = db.transaction(() => {
    let parent = db
      .prepare("SELECT id FROM todos WHERE title = ? AND parent_id IS NULL")
      .get("Completed in the last 30 days");

    if (!parent) {
      const result = db
        .prepare(
          `INSERT INTO todos (parent_id, title, notes, points, completed, created_at, sort_order)
           VALUES (NULL, ?, ?, NULL, 0, ?, 30)`
        )
        .run(
          "Completed in the last 30 days",
          "Group of randomly completed tasks",
          new Date().toISOString()
        );
      parent = { id: result.lastInsertRowid };
    }

    const update = db.prepare("UPDATE todos SET parent_id = ? WHERE id = ?");
    for (const sample of samples) {
      update.run(parent.id, sample.id);
    }
  });
  tx();
}

console.log(`Grouped ${samples.length} completed sample tasks`);
db.close();
