import type {
  Firestore,
  OrderByDirection,
  PersistenceSettings,
  SnapshotListenOptions,
  TransactionOptions,
  Unsubscribe,
} from "firebase/firestore";
import z from "zod";

export type ZodShape = z.ZodRawShape;
export type AnyZodType = z.core.$ZodType;
export type AnyZodObject = z.ZodObject<z.ZodRawShape, z.core.$ZodObjectConfig>;

type Join<Prefix extends string, Key extends string> = Prefix extends ""
  ? Key
  : `${Prefix}.${Key}`;

type UnwrapObjectLikeSchema<T extends AnyZodType> =
  T extends z.ZodOptional<infer Inner extends AnyZodType>
    ? UnwrapObjectLikeSchema<Inner>
    : T extends z.ZodExactOptional<infer Inner extends AnyZodType>
      ? UnwrapObjectLikeSchema<Inner>
      : T extends z.ZodNullable<infer Inner extends AnyZodType>
        ? UnwrapObjectLikeSchema<Inner>
        : T extends z.ZodDefault<infer Inner extends AnyZodType>
          ? UnwrapObjectLikeSchema<Inner>
          : T extends z.ZodPrefault<infer Inner extends AnyZodType>
            ? UnwrapObjectLikeSchema<Inner>
            : T extends z.ZodNonOptional<infer Inner extends AnyZodType>
              ? UnwrapObjectLikeSchema<Inner>
              : T extends z.ZodCatch<infer Inner extends AnyZodType>
                ? UnwrapObjectLikeSchema<Inner>
                : T extends z.ZodReadonly<infer Inner extends AnyZodType>
                  ? UnwrapObjectLikeSchema<Inner>
                  : T extends z.ZodSuccess<infer Inner extends AnyZodType>
                    ? UnwrapObjectLikeSchema<Inner>
                    : T extends z.ZodLazy<infer Inner extends AnyZodType>
                      ? UnwrapObjectLikeSchema<Inner>
                      : T;

type FlattenSchemaEntry<Shape extends ZodShape, Prefix extends string = ""> = {
  [Key in keyof Shape & string]: UnwrapObjectLikeSchema<
    Shape[Key]
  > extends z.ZodObject<infer Inner extends ZodShape, z.core.$ZodObjectConfig>
    ? FlattenSchemaEntry<Inner, Join<Prefix, Key>>
    : {
        key: Join<Prefix, Key>;
        value: Shape[Key];
      };
}[keyof Shape & string];

export type FlattenedZodShape<Shape extends ZodShape> = {
  [Entry in FlattenSchemaEntry<Shape> as Entry["key"]]: Entry["value"];
};

export type FlattenedZodOutput<Schema extends AnyZodObject> = {
  [Key in keyof FlattenedZodShape<Schema["shape"]>]: z.output<
    FlattenedZodShape<Schema["shape"]>[Key]
  >;
};

export type FlattenedZodInput<Schema extends AnyZodObject> = {
  [Key in keyof FlattenedZodShape<Schema["shape"]>]: z.input<
    FlattenedZodShape<Schema["shape"]>[Key]
  >;
};

export type FlatUpdateData<Schema extends AnyZodObject> = Partial<
  FlattenedZodOutput<Schema>
>;

export type FlatFieldKey<Schema extends AnyZodObject> = keyof FlattenedZodShape<
  Schema["shape"]
> &
  string;

export type FlatFieldValue<
  Schema extends AnyZodObject,
  Key extends FlatFieldKey<Schema>,
> = FlattenedZodOutput<Schema>[Key];

type ArrayElement<T> = T extends ReadonlyArray<infer Element> ? Element : never;

type NumericFlatFieldKey<Schema extends AnyZodObject> = {
  [Key in FlatFieldKey<Schema>]: FlatFieldValue<Schema, Key> extends number
    ? Key
    : never;
}[FlatFieldKey<Schema>];

export interface ArrayFieldTransform<Element> {
  arrayUnion?: Element[];
  arrayRemove?: Element[];
}

export interface IncrementFieldTransform {
  increment: number;
}

export type FlatUpdateTransforms<Schema extends AnyZodObject> = Partial<{
  [Key in FlatFieldKey<Schema>]: FlatFieldValue<Schema, Key> extends ReadonlyArray<
    any
  >
    ? ArrayFieldTransform<ArrayElement<FlatFieldValue<Schema, Key>>>
    : FlatFieldValue<Schema, Key> extends number
      ? IncrementFieldTransform
      : never;
}>;

export type FrizzleFetchSource = "default" | "cache" | "server";

type EqualityWhereOp = "<" | "<=" | "==" | "!=" | ">=" | ">";
type MembershipWhereOp = "in" | "not-in";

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

export interface FrizzleOrderByClause<Schema extends AnyZodObject> {
  field: FlatFieldKey<Schema>;
  direction?: OrderByDirection;
}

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

export interface FrizzleFetchManyOptions<Schema extends AnyZodObject>
  extends FrizzleQueryOptions<Schema> {
  source?: FrizzleFetchSource;
}

export interface FrizzleDocument<Schema extends AnyZodObject> {
  id: string;
  path: string;
  data: z.output<Schema>;
}

export interface FrizzleCountAggregation {
  type: "count";
}

export interface FrizzleSumAggregation<Schema extends AnyZodObject> {
  type: "sum";
  field: NumericFlatFieldKey<Schema>;
}

export interface FrizzleAverageAggregation<Schema extends AnyZodObject> {
  type: "average";
  field: NumericFlatFieldKey<Schema>;
}

export type FrizzleAggregation<Schema extends AnyZodObject> =
  | FrizzleCountAggregation
  | FrizzleSumAggregation<Schema>
  | FrizzleAverageAggregation<Schema>;

export type FrizzleAggregateSpec<Schema extends AnyZodObject> = Record<
  string,
  FrizzleAggregation<Schema>
>;

export type FrizzleAggregateResult<Spec extends FrizzleAggregateSpec<any>> = {
  [Key in keyof Spec]: Spec[Key] extends FrizzleAverageAggregation<any>
    ? number | null
    : number;
};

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

export interface FrizzleClient {
  table<const Shape extends Record<string, z.ZodType<unknown, unknown>>>(
    tableName: string,
    shape: Shape,
  ): FrizzleTable<z.ZodObject<{ -readonly [Key in keyof Shape]: Shape[Key] }, z.core.$strip>>;
  enableOfflinePersistence(settings?: PersistenceSettings): Promise<void>;
  onSnapshotsInSync(onSync: () => void): Unsubscribe;
}

export type TableShapeRecord = Record<string, z.ZodType<unknown, unknown>>;
export type TableObject<Shape extends TableShapeRecord> = z.ZodObject<
  { -readonly [Key in keyof Shape]: Shape[Key] },
  z.core.$strip
>;
