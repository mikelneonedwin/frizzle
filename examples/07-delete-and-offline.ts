import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

await frizzle.enableOfflinePersistence();

const sessions = frizzle.table("sessions", {
  userId: schema.string(),
  device: schema.string(),
  active: schema.boolean(),
});

await sessions.delete("session-1");

const deleted = await sessions.deleteMany([
  "session-2",
  "session-3",
  "session-4",
]);

console.log("Deleted sessions:", deleted.count);
