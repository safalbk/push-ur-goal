import { ensureDbReady, getProfileFields, listActivities, listAllTodos, resetAllData } from "./db.js";
import { firestore } from "./firebase.js";

await ensureDbReady();
await resetAllData();

const profile = await getProfileFields();
const todos = await listAllTodos();
const activities = await listActivities();
const activityLogs = await firestore.collection("activityLogs").get();
const scoreEvents = await firestore.collection("scoreEvents").get();

console.log(
  JSON.stringify(
    {
      ok: true,
      profile,
      todos: todos.length,
      activities: activities.length,
      activityLogs: activityLogs.size,
      scoreEvents: scoreEvents.size,
    },
    null,
    2
  )
);