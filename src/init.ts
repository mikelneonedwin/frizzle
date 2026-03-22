import {
  addDoc,
  arrayRemove,
  arrayUnion,
  average,
  collection,
  count as countAggregate,
  deleteDoc,
  doc,
  enableIndexedDbPersistence,
  endAt,
  endBefore,
  getAggregateFromServer,
  getCountFromServer,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  increment,
  limit,
  limitToLast,
  onSnapshot,
  onSnapshotsInSync,
  orderBy,
  query,
  runTransaction,
  setDoc,
  startAfter,
  startAt,
  sum,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type FirestoreDataConverter,
  type OrderByDirection,
  type PersistenceSettings,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type SnapshotListenOptions,
  type Transaction,
  type TransactionOptions,
  type Unsubscribe,
  type UpdateData,
} from "firebase/firestore";
import z from "zod";
import type { FirestoreSchemaBuilders } from "./schema";

type ZodShape = z.ZodRawShape;
type AnyZodType = z.core.$ZodType;
type AnyZodObject = z.ZodObject<z.ZodRawShape, z.core.$ZodObjectConfig>;
type FlatFieldKey<Schema extends AnyZodObject> = keyof FlattenedZodShape<
  Schema["shape"]
> &
  string;
type FlatFieldValue<
  Schema extends AnyZodObject,
  Key extends FlatFieldKey<Schema>,
> = FlattenedZodOutput<Schema>[Key];
type ArrayElement<T> = T extends ReadonlyArray<infer Element> ? Element : never;
type NumericFlatFieldKey<Schema extends AnyZodObject> = {
  [Key in FlatFieldKey<Schema>]: FlatFieldValue<Schema, Key> extends number
    ? Key
    : never;
}[FlatFieldKey<Schema>];

/**
 * Joins nested object keys using Firestore dot notation.
 */
type Join<Prefix extends string, Key extends string> = Prefix extends ""
  ? Key
  : `${Prefix}.${Key}`;

type FlattenSchemaEntry<Shape extends ZodShape, Prefix extends string = ""> = {
  [Key in keyof Shape & string]: Shape[Key] extends z.ZodObject<
    infer Inner extends ZodShape,
    z.core.$ZodObjectConfig
  >
    ? FlattenSchemaEntry<Inner, Join<Prefix, Key>>
    : {
        key: Join<Prefix, Key>;
        value: Shape[Key];
      };
}[keyof Shape & string];

/**
 * The dot-notation leaf shape produced from a nested Zod object schema.
 */
export type FlattenedZodShape<Shape extends ZodShape> = {
  [Entry in FlattenSchemaEntry<Shape> as Entry["key"]]: Entry["value"];
};

/**
 * The application-facing values accepted by a flattened schema.
 */
export type FlattenedZodOutput<Schema extends AnyZodObject> = {
  [Key in keyof FlattenedZodShape<Schema["shape"]>]: z.output<
    FlattenedZodShape<Schema["shape"]>[Key]
  >;
};

/**
 * The encoded Firestore values produced by a flattened schema.
 */
export type FlattenedZodInput<Schema extends AnyZodObject> = {
  [Key in keyof FlattenedZodShape<Schema["shape"]>]: z.input<
    FlattenedZodShape<Schema["shape"]>[Key]
  >;
};

/**
 * A partial dot-notation update payload derived from a nested Zod schema.
 */
export type FlatUpdateData<Schema extends AnyZodObject> = Partial<
  FlattenedZodOutput<Schema>
>;

/**
 * Atomic array operations allowed for array-valued fields.
 */
export interface ArrayFieldTransform<Element> {
  arrayUnion?: Element[];
  arrayRemove?: Element[];
}

/**
 * Atomic increment operations allowed for number-valued fields.
 */
export interface IncrementFieldTransform {
  increment: number;
}

/**
 * Atomic Firestore transforms keyed by flattened field paths.
 */
export type FlatUpdateTransforms<Schema extends AnyZodObject> = Partial<{
  [Key in FlatFieldKey<Schema>]: FlatFieldValue<Schema, Key> extends ReadonlyArray<
    any
  >
    ? ArrayFieldTransform<ArrayElement<FlatFieldValue<Schema, Key>>>
    : FlatFieldValue<Schema, Key> extends number
      ? IncrementFieldTransform
      : never;
}>;

/**
 * Supported fetch sources for one-off reads.
 */
export type FrizzleFetchSource = "default" | "cache" | "server";

type EqualityWhereOp = "<" | "<=" | "==" | "!=" | ">=" | ">";
type MembershipWhereOp = "in" | "not-in";
type ArrayWhereOp = "array-contains" | "array-contains-any";

/**
 * A typed `where` clause for flattened Firestore field paths.
 */
export type FrizzleWhereClause<Schema extends AnyZodObject> = {
  [Key in FlatFieldKey<Schema>]:
    | {
        field: Key;
        op: EqualityWhereOp;
        value: FlatFieldValue<Schema, Key>;
      }
    | {
        field: Key;
        op: MembershipWhereOp;
        value: FlatFieldValue<Schema, Key>[];
      }
    | (FlatFieldValue<Schema, Key> extends ReadonlyArray<any>
        ? {
            field: Key;
            op: "array-contains";
            value: ArrayElement<FlatFieldValue<Schema, Key>>;
          }
        : never)
    | (FlatFieldValue<Schema, Key> extends ReadonlyArray<any>
        ? {
            field: Key;
            op: "array-contains-any";
            value: ArrayElement<FlatFieldValue<Schema, Key>>[];
          }
        : never);
}[FlatFieldKey<Schema>];

/**
 * A typed `orderBy` clause for flattened Firestore field paths.
 */
export interface FrizzleOrderByClause<Schema extends AnyZodObject> {
  field: FlatFieldKey<Schema>;
  direction?: OrderByDirection;
}

/**
 * Query options shared by fetch, listen, and aggregation methods.
 */
export interface FrizzleQueryOptions<Schema extends AnyZodObject> {
  where?: readonly FrizzleWhereClause<Schema>[];
  orderBy?: readonly FrizzleOrderByClause<Schema>[];
  limit?: number;
  limitToLast?: number;
  startAt?: readonly unknown[];
  startAfter?: readonly unknown[];
  endAt?: readonly unknown[];
  endBefore?: readonly unknown[];
}

/**
 * Query options for one-off reads that may target cache or server explicitly.
 */
export interface FrizzleFetchManyOptions<Schema extends AnyZodObject>
  extends FrizzleQueryOptions<Schema> {
  source?: FrizzleFetchSource;
}

/**
 * A materialized document returned by Frizzle reads and listeners.
 */
export interface FrizzleDocument<Schema extends AnyZodObject> {
  id: string;
  path: string;
  data: z.output<Schema>;
}

/**
 * A count aggregate request.
 */
export interface FrizzleCountAggregation {
  type: "count";
}

/**
 * A sum aggregate request for numeric fields.
 */
export interface FrizzleSumAggregation<Schema extends AnyZodObject> {
  type: "sum";
  field: NumericFlatFieldKey<Schema>;
}

/**
 * An average aggregate request for numeric fields.
 */
export interface FrizzleAverageAggregation<Schema extends AnyZodObject> {
  type: "average";
  field: NumericFlatFieldKey<Schema>;
}

/**
 * Supported aggregate definitions.
 */
export type FrizzleAggregation<Schema extends AnyZodObject> =
  | FrizzleCountAggregation
  | FrizzleSumAggregation<Schema>
  | FrizzleAverageAggregation<Schema>;

/**
 * A typed aggregate specification keyed by user-defined aliases.
 */
export type FrizzleAggregateSpec<Schema extends AnyZodObject> = Record<
  string,
  FrizzleAggregation<Schema>
>;

/**
 * The result shape produced by a typed aggregate specification.
 */
export type FrizzleAggregateResult<Spec extends FrizzleAggregateSpec<any>> = {
  [Key in keyof Spec]: Spec[Key] extends FrizzleAverageAggregation<any>
    ? number | null
    : number;
};

/**
 * A transaction helper scoped to a single table.
 */
export interface FrizzleTableTransaction<Schema extends AnyZodObject> {
  fetch(id: string): Promise<FrizzleDocument<Schema> | null>;
  upsert(id: string, data: z.output<Schema>): void;
  update(
    id: string,
    data: FlatUpdateData<Schema>,
    transforms?: FlatUpdateTransforms<Schema>,
  ): void;
  delete(id: string): void;
}

function flattenZodObject(
  shape: ZodShape,
  prefix = "",
): Record<string, AnyZodType> {
  const result: Record<string, AnyZodType> = {};

  for (const key in shape) {
    const value = shape[key]!;
    const nextKey = prefix ? `${prefix}.${key}` : key;

    if (value instanceof z.ZodObject) {
      Object.assign(result, flattenZodObject(value.shape, nextKey));
      continue;
    }

    result[nextKey] = value;
  }

  return result;
}

function encodeFieldValue(fieldSchema: z.ZodType, value: unknown): unknown {
  return fieldSchema.encode(value as never);
}

function encodeArrayTransformValues(
  fieldSchema: z.ZodType,
  values: unknown[],
): unknown[] {
  return fieldSchema.encode(values as never) as unknown[];
}

function encodeArrayElementValue(
  fieldSchema: z.ZodType,
  value: unknown,
): unknown {
  const encoded = encodeArrayTransformValues(fieldSchema, [value]);
  return encoded[0];
}

function isIncrementFieldTransform(
  value: unknown,
): value is IncrementFieldTransform {
  return typeof value === "object" && value !== null && "increment" in value;
}

function isArrayFieldTransform(
  value: unknown,
): value is ArrayFieldTransform<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    ("arrayUnion" in value || "arrayRemove" in value)
  );
}

function buildAtomicUpdate<Schema extends AnyZodObject>(
  flatShape: Record<string, z.ZodType>,
  transforms: FlatUpdateTransforms<Schema> | undefined,
): UpdateData<FlattenedZodInput<Schema>> {
  const atomicUpdate: Record<string, unknown> = {};

  if (!transforms) {
    return atomicUpdate as UpdateData<FlattenedZodInput<Schema>>;
  }

  for (const [key, operation] of Object.entries(
    transforms as Record<string, unknown>,
  )) {
    if (!operation) {
      continue;
    }

    if (isIncrementFieldTransform(operation)) {
      atomicUpdate[key] = increment(operation.increment);
      continue;
    }

    const fieldSchema = flatShape[key];
    if (!fieldSchema || !isArrayFieldTransform(operation)) {
      continue;
    }

    if (operation.arrayUnion?.length) {
      atomicUpdate[key] = arrayUnion(
        ...encodeArrayTransformValues(fieldSchema, operation.arrayUnion),
      );
    }

    if (operation.arrayRemove?.length) {
      atomicUpdate[key] = arrayRemove(
        ...encodeArrayTransformValues(fieldSchema, operation.arrayRemove),
      );
    }
  }

  return atomicUpdate as UpdateData<FlattenedZodInput<Schema>>;
}

function buildQueryConstraints<Schema extends AnyZodObject>(
  flatShape: Record<string, z.ZodType>,
  options: FrizzleQueryOptions<Schema> | undefined,
): unknown[] {
  if (!options) {
    return [];
  }

  const constraints: unknown[] = [];

  for (const clause of options.where ?? []) {
    const fieldSchema = flatShape[clause.field];
    if (!fieldSchema) {
      continue;
    }

    switch (clause.op) {
      case "in":
      case "not-in":
        constraints.push(
          where(
            clause.field,
            clause.op,
            clause.value.map((value) => encodeFieldValue(fieldSchema, value)),
          ),
        );
        break;
      case "array-contains":
        constraints.push(
          where(
            clause.field,
            clause.op,
            encodeArrayElementValue(fieldSchema, clause.value),
          ),
        );
        break;
      case "array-contains-any":
        constraints.push(
          where(
            clause.field,
            clause.op,
            clause.value.map((value) => encodeArrayElementValue(fieldSchema, value)),
          ),
        );
        break;
      default:
        constraints.push(
          where(clause.field, clause.op, encodeFieldValue(fieldSchema, clause.value)),
        );
    }
  }

  for (const clause of options.orderBy ?? []) {
    constraints.push(orderBy(clause.field, clause.direction));
  }

  if (typeof options.limit === "number") {
    constraints.push(limit(options.limit));
  }

  if (typeof options.limitToLast === "number") {
    constraints.push(limitToLast(options.limitToLast));
  }

  const orderFields = options.orderBy ?? [];
  const encodeCursorValues = (values: readonly unknown[]) =>
    values.map((value, index) => {
      const orderField = orderFields[index];
      if (!orderField) {
        return value;
      }

      const fieldSchema = flatShape[orderField.field];
      return fieldSchema ? encodeFieldValue(fieldSchema, value) : value;
    });

  if (options.startAt) {
    constraints.push(startAt(...encodeCursorValues(options.startAt)));
  }

  if (options.startAfter) {
    constraints.push(startAfter(...encodeCursorValues(options.startAfter)));
  }

  if (options.endAt) {
    constraints.push(endAt(...encodeCursorValues(options.endAt)));
  }

  if (options.endBefore) {
    constraints.push(endBefore(...encodeCursorValues(options.endBefore)));
  }

  return constraints;
}

function buildCollectionQuery<AppData, DbData extends Record<string, unknown>>(
  base: Query<AppData, DbData>,
  constraints: unknown[],
): Query<AppData, DbData> {
  if (constraints.length === 0) {
    return base;
  }

  return query(base, ...(constraints as []));
}

async function getDocumentWithSource<AppData, DbData extends Record<string, unknown>>(
  ref: DocumentReference<AppData, DbData>,
  source: FrizzleFetchSource = "default",
) {
  switch (source) {
    case "cache":
      return getDocFromCache(ref);
    case "server":
      return getDocFromServer(ref);
    default:
      return getDoc(ref);
  }
}

async function getQuerySnapshotWithSource<AppData, DbData extends Record<string, unknown>>(
  target: Query<AppData, DbData>,
  source: FrizzleFetchSource = "default",
) {
  switch (source) {
    case "cache":
      return getDocsFromCache(target);
    case "server":
      return getDocsFromServer(target);
    default:
      return getDocs(target);
  }
}

function toFrizzleDocument<Schema extends AnyZodObject>(
  snapshot: QueryDocumentSnapshot<z.output<Schema>, z.input<Schema>>,
): FrizzleDocument<Schema> {
  return {
    id: snapshot.id,
    path: snapshot.ref.path,
    data: snapshot.data(),
  };
}

function maybeFrizzleDocument<Schema extends AnyZodObject>(
  snapshot: Awaited<
    ReturnType<
      typeof getDoc<z.output<Schema>, z.input<Schema>>
    >
  >,
): FrizzleDocument<Schema> | null {
  if (!snapshot.exists()) {
    return null;
  }

  return {
    id: snapshot.id,
    path: snapshot.ref.path,
    data: snapshot.data(),
  };
}

function mapQuerySnapshot<Schema extends AnyZodObject>(
  snapshot: QuerySnapshot<z.output<Schema>, z.input<Schema>>,
): FrizzleDocument<Schema>[] {
  return snapshot.docs.map((docSnapshot) => toFrizzleDocument<Schema>(docSnapshot));
}

function buildAggregateSpec<Schema extends AnyZodObject, Spec extends FrizzleAggregateSpec<Schema>>(
  spec: Spec,
) {
  const aggregateSpec: Record<string, unknown> = {};

  for (const [alias, aggregate] of Object.entries(spec)) {
    switch (aggregate.type) {
      case "count":
        aggregateSpec[alias] = countAggregate();
        break;
      case "sum":
        aggregateSpec[alias] = sum(aggregate.field);
        break;
      case "average":
        aggregateSpec[alias] = average(aggregate.field);
        break;
    }
  }

  return aggregateSpec as never;
}

/**
 * Builds a flat Zod object whose keys mirror Firestore dot-notation update paths.
 */
export function flattenZodSchema<const Shape extends ZodShape>(
  schema: z.ZodObject<Shape, z.core.$ZodObjectConfig>,
): z.ZodObject<FlattenedZodShape<Shape>, z.core.$strip> {
  return z.object(flattenZodObject(schema.shape)) as z.ZodObject<
    FlattenedZodShape<Shape>,
    z.core.$strip
  >;
}

/**
 * The API returned for a registered collection.
 */
export interface FrizzleTable<Schema extends AnyZodObject> {
  insert(data: z.output<Schema>): Promise<{ id: string; path: string }>;
  upsert(id: string, data: z.output<Schema>): Promise<void>;
  update(
    id: string,
    data: FlatUpdateData<Schema>,
    transforms?: FlatUpdateTransforms<Schema>,
  ): Promise<void>;
  delete(id: string): Promise<void>;
  deleteMany(ids: readonly string[]): Promise<{ count: number }>;
  fetch(
    id: string,
    options?: { source?: FrizzleFetchSource },
  ): Promise<FrizzleDocument<Schema> | null>;
  fetchAll(options?: FrizzleFetchManyOptions<Schema>): Promise<FrizzleDocument<Schema>[]>;
  count(options?: FrizzleQueryOptions<Schema>): Promise<number>;
  aggregate<const Spec extends FrizzleAggregateSpec<Schema>>(
    spec: Spec,
    options?: FrizzleQueryOptions<Schema>,
  ): Promise<FrizzleAggregateResult<Spec>>;
  subscribe(
    id: string,
    onNext: (document: FrizzleDocument<Schema> | null) => void,
    onError?: (error: Error) => void,
    options?: SnapshotListenOptions,
  ): Unsubscribe;
  subscribeAll(
    onNext: (documents: FrizzleDocument<Schema>[]) => void,
    options?: FrizzleQueryOptions<Schema>,
    listenOptions?: SnapshotListenOptions,
    onError?: (error: Error) => void,
  ): Unsubscribe;
  transaction<T>(
    updateFunction: (transaction: FrizzleTableTransaction<Schema>) => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T>;
}

/**
 * The main Frizzle client API.
 */
export interface FrizzleClient {
  table<const Shape extends Record<string, FirestoreSchemaBuilders>>(
    tableName: string,
    shape: Shape,
  ): FrizzleTable<z.ZodObject<Shape, z.core.$strip>>;
  /**
   * Enables IndexedDB persistence on the bound Firestore instance.
   *
   * Per the Firestore SDK, call this before performing other database work.
   */
  enableOfflinePersistence(
    settings?: PersistenceSettings,
  ): Promise<void>;
  /**
   * Registers a callback that fires when all active snapshot listeners are in sync.
   */
  onSnapshotsInSync(onSync: () => void): Unsubscribe;
}

function createTableTransaction<Schema extends AnyZodObject>(
  transaction: Transaction,
  flatShape: Record<string, z.ZodType>,
  tableSchema: Schema,
  flatUpdateSchema: z.ZodObject<any, z.core.$strip>,
  collectionRef: Query<z.output<Schema>, z.input<Schema>>,
): FrizzleTableTransaction<Schema> {
  return {
    async fetch(id: string) {
      const snapshot = await transaction.get(
        doc(collectionRef as never, id) as DocumentReference<
          z.output<Schema>,
          z.input<Schema>
        >,
      );
      return maybeFrizzleDocument<Schema>(snapshot as never);
    },

    upsert(id: string, data: z.output<Schema>) {
      transaction.set(
        doc(collectionRef as never, id) as DocumentReference<
          z.output<Schema>,
          z.input<Schema>
        >,
        data,
      );
    },

    update(id: string, data: FlatUpdateData<Schema>, transforms) {
      const parsed = flatUpdateSchema.parse(data);
      const encoded = flatUpdateSchema.encode(parsed) as UpdateData<z.input<Schema>>;
      const atomic = buildAtomicUpdate<Schema>(flatShape, transforms) as UpdateData<
        z.input<Schema>
      >;
      const payload = {
        ...(encoded as Record<string, unknown>),
        ...(atomic as Record<string, unknown>),
      } as UpdateData<z.input<Schema>>;

      transaction.update(
        doc(collectionRef as never, id) as DocumentReference<
          z.output<Schema>,
          z.input<Schema>
        >,
        payload,
      );
    },

    delete(id: string) {
      transaction.delete(
        doc(collectionRef as never, id) as DocumentReference<
          z.output<Schema>,
          z.input<Schema>
        >,
      );
    },
  };
}

/**
 * Creates a Frizzle client bound to a Firestore instance.
 */
export function init(db: Firestore): FrizzleClient {
  return {
    table<const Shape extends Record<string, FirestoreSchemaBuilders>>(
      tableName: string,
      shape: Shape,
    ): FrizzleTable<z.ZodObject<{ -readonly [Key in keyof Shape]: Shape[Key] }, z.core.$strip>> {
      const tableSchema = z.object(shape);
      type TableShape = typeof tableSchema.shape;
      type TableSchema = z.ZodObject<TableShape, z.core.$strip>;
      const typedTableSchema = tableSchema as TableSchema;
      const flatSchema = flattenZodSchema(typedTableSchema);
      const flatShape = flatSchema.shape as Record<string, z.ZodType>;
      const flatUpdateSchema = flatSchema.partial();

      type DbData = z.input<TableSchema>;
      type AppData = z.output<TableSchema>;

      const converter: FirestoreDataConverter<AppData, DbData> = {
        toFirestore: (value: AppData) => typedTableSchema.encode(value),
        fromFirestore: (
          snapshot: QueryDocumentSnapshot<DbData>,
          options,
        ): AppData => typedTableSchema.decode(snapshot.data(options)),
      };

      const col = collection(db, tableName).withConverter(converter);
      const makeQuery = (options?: FrizzleQueryOptions<TableSchema>) =>
        buildCollectionQuery(
          col,
          buildQueryConstraints<TableSchema>(flatShape, options),
        );

      return {
        async insert(data: AppData) {
          const snapshot = await addDoc(col, data);
          return { id: snapshot.id, path: snapshot.path };
        },

        async upsert(id: string, data: AppData) {
          await setDoc(doc(col, id), data);
        },

        async update(
          id: string,
          data: FlatUpdateData<TableSchema>,
          transforms?: FlatUpdateTransforms<TableSchema>,
        ) {
          const parsed = flatUpdateSchema.parse(data);
          const encoded = flatUpdateSchema.encode(parsed) as UpdateData<DbData>;
          const atomic = buildAtomicUpdate<TableSchema>(flatShape, transforms) as UpdateData<DbData>;
          const payload = {
            ...(encoded as Record<string, unknown>),
            ...(atomic as Record<string, unknown>),
          } as UpdateData<DbData>;
          await updateDoc(doc(col, id), payload);
        },

        async delete(id: string) {
          await deleteDoc(doc(col, id));
        },

        async deleteMany(ids: readonly string[]) {
          let deleted = 0;

          for (let index = 0; index < ids.length; index += 500) {
            const batch = writeBatch(db);
            const chunk = ids.slice(index, index + 500);

            for (const id of chunk) {
              batch.delete(doc(col, id));
            }

            await batch.commit();
            deleted += chunk.length;
          }

          return { count: deleted };
        },

        async fetch(id: string, options) {
          const snapshot = await getDocumentWithSource(
            doc(col, id),
            options?.source,
          );
          return maybeFrizzleDocument<TableSchema>(snapshot as never);
        },

        async fetchAll(options) {
          const snapshot = await getQuerySnapshotWithSource(
            makeQuery(options),
            options?.source,
          );
          return mapQuerySnapshot<TableSchema>(snapshot as never);
        },

        async count(options) {
          const snapshot = await getCountFromServer(makeQuery(options));
          return snapshot.data().count;
        },

        async aggregate<const Spec extends FrizzleAggregateSpec<TableSchema>>(
          spec: Spec,
          options?: FrizzleQueryOptions<TableSchema>,
        ) {
          const snapshot = await getAggregateFromServer(
            makeQuery(options),
            buildAggregateSpec<TableSchema, Spec>(spec),
          );
          return snapshot.data() as FrizzleAggregateResult<Spec>;
        },

        subscribe(id, onNext, onError, options) {
          const ref = doc(col, id);
          return options
            ? onSnapshot(
                ref,
                options,
                (snapshot) =>
                  onNext(maybeFrizzleDocument<TableSchema>(snapshot as never)),
                onError,
              )
            : onSnapshot(
                ref,
                (snapshot) =>
                  onNext(maybeFrizzleDocument<TableSchema>(snapshot as never)),
                onError,
              );
        },

        subscribeAll(onNext, options, listenOptions, onError) {
          const target = makeQuery(options);
          return listenOptions
            ? onSnapshot(
                target,
                listenOptions,
                (snapshot) =>
                  onNext(mapQuerySnapshot<TableSchema>(snapshot as never)),
                onError,
              )
            : onSnapshot(
                target,
                (snapshot) =>
                  onNext(mapQuerySnapshot<TableSchema>(snapshot as never)),
                onError,
              );
        },

        transaction<T>(
          updateFunction: (
            transaction: FrizzleTableTransaction<TableSchema>,
          ) => Promise<T>,
          options?: TransactionOptions,
        ) {
          return runTransaction(
            db,
            async (transaction) =>
              updateFunction(
                createTableTransaction<TableSchema>(
                  transaction,
                  flatShape,
                  typedTableSchema,
                  flatUpdateSchema,
                  col,
                ),
              ),
            options,
          );
        },
      };
    },

    enableOfflinePersistence(settings) {
      return enableIndexedDbPersistence(db, settings);
    },

    onSnapshotsInSync(onSync) {
      return onSnapshotsInSync(db, onSync);
    },
  };
}
