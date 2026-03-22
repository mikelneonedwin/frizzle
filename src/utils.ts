import {
  arrayRemove,
  arrayUnion,
  average,
  count as countAggregate,
  endAt,
  endBefore,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  getDocs,
  getDocsFromCache,
  getDocsFromServer,
  increment,
  limit,
  limitToLast,
  orderBy,
  query,
  startAfter,
  startAt,
  sum,
  where,
  type AggregateSpec,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type UpdateData,
} from "firebase/firestore";
import z from "zod";
import type {
  AnyZodObject,
  AnyZodType,
  ArrayFieldTransform,
  FlatUpdateTransforms,
  FlattenedZodInput,
  FrizzleAggregateSpec,
  FrizzleDocument,
  FrizzleFetchSource,
  FrizzleQueryOptions,
  IncrementFieldTransform,
  ZodShape,
  FlattenedZodShape,
} from "./types";

function unwrapObjectSchema(
  schema: AnyZodType,
): z.ZodObject<ZodShape, z.core.$ZodObjectConfig> | null {
  if (schema instanceof z.ZodObject) {
    return schema;
  }

  if (
    schema instanceof z.ZodOptional ||
    schema instanceof z.ZodExactOptional ||
    schema instanceof z.ZodNullable ||
    schema instanceof z.ZodDefault ||
    schema instanceof z.ZodPrefault ||
    schema instanceof z.ZodNonOptional ||
    schema instanceof z.ZodCatch ||
    schema instanceof z.ZodReadonly ||
    schema instanceof z.ZodSuccess ||
    schema instanceof z.ZodLazy
  ) {
    return unwrapObjectSchema(schema.unwrap() as AnyZodType);
  }

  return null;
}

export function flattenZodObject(
  shape: ZodShape,
  prefix = "",
): Record<string, AnyZodType> {
  const result: Record<string, AnyZodType> = {};

  for (const key in shape) {
    const value = shape[key]!;
    const nextKey = prefix ? `${prefix}.${key}` : key;
    const nestedObject = unwrapObjectSchema(value);

    if (nestedObject) {
      Object.assign(result, flattenZodObject(nestedObject.shape, nextKey));
      continue;
    }

    result[nextKey] = value;
  }

  return result;
}

export function flattenZodSchema<const Shape extends ZodShape>(
  schema: z.ZodObject<Shape, z.core.$ZodObjectConfig>,
): z.ZodObject<FlattenedZodShape<Shape>, z.core.$strip> {
  return z.object(flattenZodObject(schema.shape)) as z.ZodObject<
    FlattenedZodShape<Shape>,
    z.core.$strip
  >;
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

export function assertNoOverlappingUpdateKeys(
  data: Record<string, unknown>,
  transforms?: Record<string, unknown>,
): void {
  if (!transforms) {
    return;
  }

  const collisions = Object.keys(data).filter((key) => key in transforms);
  if (collisions.length > 0) {
    throw new Error(
      `Cannot update and transform the same field in one call: ${collisions.join(
        ", ",
      )}`,
    );
  }
}

export function buildAtomicUpdate<Schema extends AnyZodObject>(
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

    if (operation.arrayUnion?.length && operation.arrayRemove?.length) {
      throw new Error(
        `Cannot apply both arrayUnion and arrayRemove on field "${key}" in a single update.`,
      );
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

export function buildQueryConstraints<Schema extends AnyZodObject>(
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

export function buildCollectionQuery<AppData, DbData extends Record<string, unknown>>(
  base: Query<AppData, DbData>,
  constraints: unknown[],
): Query<AppData, DbData> {
  if (constraints.length === 0) {
    return base;
  }

  return query(base, ...(constraints as []));
}

export async function getDocumentWithSource<
  AppData,
  DbData extends Record<string, unknown>,
>(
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

export async function getQuerySnapshotWithSource<
  AppData,
  DbData extends Record<string, unknown>,
>(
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

export function toFrizzleDocument<Schema extends AnyZodObject>(
  snapshot: QueryDocumentSnapshot<z.output<Schema>, z.input<Schema>>,
): FrizzleDocument<Schema> {
  return {
    id: snapshot.id,
    path: snapshot.ref.path,
    data: snapshot.data(),
  };
}

export function maybeFrizzleDocument<Schema extends AnyZodObject>(
  snapshot: Awaited<ReturnType<typeof getDoc<z.output<Schema>, z.input<Schema>>>>,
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

export function mapQuerySnapshot<Schema extends AnyZodObject>(
  snapshot: QuerySnapshot<z.output<Schema>, z.input<Schema>>,
): FrizzleDocument<Schema>[] {
  return snapshot.docs.map((docSnapshot) => toFrizzleDocument<Schema>(docSnapshot));
}

export function buildAggregateSpec<
  Schema extends AnyZodObject,
  Spec extends FrizzleAggregateSpec<Schema>,
>(spec: Spec): AggregateSpec {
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

  return aggregateSpec as AggregateSpec;
}
