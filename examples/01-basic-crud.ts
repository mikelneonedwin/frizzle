import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const users = frizzle.table("users", {
  name: schema.string(),
  age: schema.number().int(),
  email: schema.email(),
  createdAt: schema.firestoreDate(),
  profile: schema.object({
    bio: schema.string(),
    city: schema.string(),
  }),
});

const inserted = await users.insert({
  name: "Ada Lovelace",
  age: 28,
  email: "ada@example.com",
  createdAt: new Date(),
  profile: {
    bio: "Mathematician",
    city: "London",
  },
});

await users.upsert(inserted.id, {
  name: "Ada Lovelace",
  age: 29,
  email: "ada@example.com",
  createdAt: new Date(),
  profile: {
    bio: "First programmer",
    city: "London",
  },
});

const user = await users.fetch(inserted.id);

if (user) {
  user.data.createdAt
  console.log(user.id, user.path, user.data.profile.bio);
}
