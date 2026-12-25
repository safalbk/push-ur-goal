import { ensureDbReady, resetEveryUserData } from "./db.js";
import { firestore } from "./firebase.js";

await ensureDbReady();
await resetEveryUserData();

const users = await firestore.collection("users").get();
console.log(
  JSON.stringify(
    {
      ok: true,
      users: users.size,
    },
    null,
    2
  )
);