import { Timestamp } from "firebase/firestore";

import z from "zod";

export * from "zod";

/**
 * Values that can be encoded into Firestore by the bundled schema helpers.
 */
export type FirestoreValue =
  | string
  | number
  | boolean
  | null
  | Date
  | Timestamp
  | FirestoreValue[]
  | { [key: string]: FirestoreValue };

/**
 * A Zod schema or codec that accepts application values and encodes them into a
 * Firestore-compatible representation.
 */
export type FirestoreSchemaBuilder = z.ZodType<unknown, FirestoreValue>;

/**
 * Backwards-compatible alias for collection shape values.
 */
export type FirestoreSchemaBuilders = FirestoreSchemaBuilder;

/**
 * Creates a codec that decodes Firestore `Timestamp` values into `Date`
 * instances and encodes `Date` values back into `Timestamp`.
 */
export const firestoreDate = () =>
  z.codec(z.instanceof(Timestamp), z.date(), {
    decode: (timestamp) => timestamp.toDate(),
    encode: (date) => Timestamp.fromDate(date),
  });
