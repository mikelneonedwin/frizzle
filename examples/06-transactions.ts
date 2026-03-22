import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const inventory = frizzle.table("inventory", {
  sku: schema.string(),
  name: schema.string(),
  stock: schema.number().int(),
  reservedBy: schema.array(schema.string()),
});

await inventory.transaction(async (tx) => {
  const item = await tx.fetch("sku-123");

  if (!item) {
    tx.upsert("sku-123", {
      sku: "sku-123",
      name: "Mechanical Keyboard",
      stock: 10,
      reservedBy: [],
    });
    return;
  }

  if (item.data.stock <= 0) {
    return;
  }

  tx.update(
    "sku-123",
    {},
    {
      stock: { increment: -1 },
      reservedBy: { arrayUnion: ["user-42"] },
    },
  );
});
