# Frizzle

Frizzle is a typed Firestore wrapper built around Zod 4 schemas. It keeps your
application-facing types and Firestore-encoded types aligned, while exposing a
small API for documents, updates, queries, realtime listeners, aggregations,
transactions, and offline support.

## Install

```bash
bun install
```

## Quick Start

```ts
import type { Firestore } from "firebase/firestore";
import { init, schema } from "frizzle";

declare const db: Firestore;

const frizzle = init(db);

const users = frizzle.table("users", {
  name: schema.string(),
  age: schema.number().int(),
  createdAt: schema.firestoreDate(),
  profile: schema.object({
    city: schema.string(),
  }),
});

const created = await users.insert({
  name: "Ada",
  age: 28,
  createdAt: new Date(),
  profile: { city: "London" },
});

await users.update(created.id, {
  "profile.city": "Lagos",
});

const user = await users.fetch(created.id);
```

## Features

- Zod-backed table schemas with proper Firestore encode/decode support
- dot-notation updates inferred from nested object schemas
- atomic transforms for arrays and numeric increments
- typed `fetch`, `fetchAll`, `delete`, `deleteMany`, and realtime subscriptions
- typed filtering, ordering, pagination, count, sum, and average aggregations
- table-scoped transactions
- IndexedDB persistence helpers

## Defining Schemas

Frizzle re-exports Zod through `schema`, plus a `firestoreDate()` codec for
working with Firestore `Timestamp` values as `Date` instances in application
code.

```ts
const posts = frizzle.table("posts", {
  title: schema.string(),
  tags: schema.array(schema.string()),
  publishedAt: schema.firestoreDate(),
  stats: schema.object({
    views: schema.number().int(),
  }),
});
```

## Flat Updates

Nested object fields become typed dot-notation update paths.

```ts
await posts.update(
  "post-1",
  {
    "stats.views": 101,
  },
  {
    tags: {
      arrayUnion: ["firebase"],
    },
  },
);
```

## Queries

`fetchAll()` supports typed filters, ordering, limits, and cursors.

```ts
const results = await posts.fetchAll({
  where: [
    { field: "title", op: "!=", value: "" },
    { field: "tags", op: "array-contains", value: "firebase" },
  ],
  orderBy: [{ field: "stats.views", direction: "desc" }],
  limit: 20,
});
```

## Aggregations

Use `count()` for simple counts or `aggregate()` for aliased aggregate queries.

```ts
const stats = await posts.aggregate({
  total: { type: "count" },
  totalViews: { type: "sum", field: "stats.views" },
  avgViews: { type: "average", field: "stats.views" },
});
```

## Realtime

Subscribe to a single document or a filtered query.

```ts
const stop = posts.subscribeAll((docs) => {
  console.log(docs.length);
}, {
  where: [{ field: "tags", op: "array-contains", value: "firebase" }],
});

stop();
```

## Transactions

Transactions are table-scoped and keep the same typed API surface.

```ts
await posts.transaction(async (tx) => {
  const post = await tx.fetch("post-1");

  if (!post) {
    return;
  }

  tx.update("post-1", {}, {
    "stats.views": { increment: 1 },
  });
});
```

## Offline Support

```ts
await frizzle.enableOfflinePersistence();
```

Call this before doing normal Firestore work, matching the Firestore SDK
requirement.

## Examples

See [examples/README.md](./examples/README.md) for the full example index.

- [examples/01-basic-crud.ts](./examples/01-basic-crud.ts)
- [examples/02-flat-updates.ts](./examples/02-flat-updates.ts)
- [examples/03-queries-and-pagination.ts](./examples/03-queries-and-pagination.ts)
- [examples/04-aggregations.ts](./examples/04-aggregations.ts)
- [examples/05-realtime.ts](./examples/05-realtime.ts)
- [examples/06-transactions.ts](./examples/06-transactions.ts)
- [examples/07-delete-and-offline.ts](./examples/07-delete-and-offline.ts)
