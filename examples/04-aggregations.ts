import type { Firestore } from "firebase/firestore";
import { init, schema } from "../index";

declare const db: Firestore;

const frizzle = init(db);

const orders = frizzle.table("orders", {
  customerId: schema.string(),
  total: schema.number(),
  status: schema.enum(["pending", "paid", "cancelled"]),
  itemCount: schema.number().int(),
});

const paidOrderCount = await orders.count({
  where: [{ field: "status", op: "==", value: "paid" }],
});

const stats = await orders.aggregate(
  {
    totalOrders: { type: "count" },
    grossRevenue: { type: "sum", field: "total" },
    averageItems: { type: "average", field: "itemCount" },
  },
  {
    where: [{ field: "status", op: "==", value: "paid" }],
  },
);

console.log(paidOrderCount, stats.totalOrders, stats.grossRevenue, stats.averageItems);
