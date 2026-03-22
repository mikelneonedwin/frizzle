import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const posts = frizzle.table("posts", {
  title: schema.string(),
  status: schema.enum(["draft", "published", "archived"]),
  likes: schema.number().int(),
  tags: schema.array(schema.string()),
  author: schema.object({
    id: schema.string(),
    name: schema.string(),
  }),
});

const firstPage = await posts.fetchAll({
  where: [
    { field: "status", op: "==", value: "published" },
    { field: "likes", op: ">=", value: 100 },
    { field: "tags", op: "array-contains", value: "firebase" },
  ],
  orderBy: [
    { field: "likes", direction: "desc" },
    { field: "title", direction: "asc" },
  ],
  limit: 10,
});

const secondPage = await posts.fetchAll({
  where: [{ field: "status", op: "==", value: "published" }],
  orderBy: [{ field: "likes", direction: "desc" }],
  startAfter: [100],
  limit: 10,
});

console.log(firstPage.length, secondPage.length);
