import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const cities = frizzle.table("cities", {
  name: schema.string(),
  population: schema.number().int(),
  regions: schema.array(schema.string()),
  metrics: schema.object({
    score: schema.number(),
    rank: schema.number().int(),
  }),
});

await cities.update(
  "dc",
  {
    "metrics.score": 97,
    "metrics.rank": 1,
    name: "Washington",
  },
  {
    regions: {
      arrayUnion: ["greater_virginia"],
      arrayRemove: ["east_coast"],
    },
    population: {
      increment: 50,
    },
  },
);

await cities.update("sf", {
  "metrics.score": 88,
});
