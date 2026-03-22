import {
  addDoc,
  collection,
  type CollectionReference,
  deleteDoc,
  doc,
  enableIndexedDbPersistence,
  getAggregateFromServer,
  getCountFromServer,
  onSnapshot,
  onSnapshotsInSync,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type Transaction,
  type TransactionOptions,
  type UpdateData,
} from "firebase/firestore";
import z from "zod";
import type {
  FlatUpdateData,
  FlatUpdateTransforms,
  FrizzleAggregateSpec,
  FrizzleAggregateResult,
  FrizzleClient,
  FrizzleFetchManyOptions,
  FrizzleQueryOptions,
  FrizzleTable,
  FrizzleTableTransaction,
  TableObject,
  TableShapeRecord,
} from "./types";
import {
  assertNoOverlappingUpdateKeys,
  buildAggregateSpec,
  buildAtomicUpdate,
  buildCollectionQuery,
  buildQueryConstraints,
  flattenZodSchema,
  getDocumentWithSource,
  getQuerySnapshotWithSource,
  mapQuerySnapshot,
  maybeFrizzleDocument,
} from "./utils";

function createTableTransaction<Schema extends TableObject<TableShapeRecord>>(
  transaction: Transaction,
  flatShape: Record<string, z.ZodType>,
  flatUpdateSchema: z.ZodObject<any, z.core.$strip>,
  collectionRef: CollectionReference<z.output<Schema>, z.input<Schema>>,
): FrizzleTableTransaction<Schema> {
  return {
    async fetch(id: string) {
      const snapshot = await transaction.get(
        doc(collectionRef, id) as DocumentReference<z.output<Schema>, z.input<Schema>>,
      );
      return maybeFrizzleDocument<Schema>(snapshot as never);
    },

    upsert(id: string, data) {
      transaction.set(
        doc(collectionRef, id) as DocumentReference<z.output<Schema>, z.input<Schema>>,
        data,
      );
    },

    update(id, data, transforms) {
      assertNoOverlappingUpdateKeys(
        data as Record<string, unknown>,
        transforms as Record<string, unknown> | undefined,
      );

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
        doc(collectionRef, id) as DocumentReference<z.output<Schema>, z.input<Schema>>,
        payload,
      );
    },

    delete(id: string) {
      transaction.delete(
        doc(collectionRef, id) as DocumentReference<z.output<Schema>, z.input<Schema>>,
      );
    },
  };
}

export {
  type ArrayFieldTransform,
  type FlatUpdateData,
  type FlatUpdateTransforms,
  type FlattenedZodInput,
  type FlattenedZodOutput,
  type FlattenedZodShape,
  type FrizzleAggregateResult,
  type FrizzleAggregateSpec,
  type FrizzleAggregation,
  type FrizzleAverageAggregation,
  type FrizzleClient,
  type FrizzleCountAggregation,
  type FrizzleDocument,
  type FrizzleFetchManyOptions,
  type FrizzleFetchSource,
  type FrizzleOrderByClause,
  type FrizzleQueryOptions,
  type FrizzleSumAggregation,
  type FrizzleTable,
  type FrizzleTableTransaction,
  type FrizzleWhereClause,
  type IncrementFieldTransform,
} from "./types";
export { flattenZodSchema } from "./utils";

/**
 * Creates a Frizzle client bound to a Firestore instance.
 */
export function init(db: Firestore): FrizzleClient {
  return {
    table<const Shape extends TableShapeRecord>(
      tableName: string,
      shape: Shape,
    ): FrizzleTable<TableObject<Shape>> {
      const typedTableSchema = z.object(shape) as TableObject<Shape>;
      const flatSchema = flattenZodSchema(typedTableSchema);
      const flatShape = flatSchema.shape as Record<string, z.ZodType>;
      const flatUpdateSchema = flatSchema.partial();

      type TableSchema = TableObject<Shape>;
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
          assertNoOverlappingUpdateKeys(
            data as Record<string, unknown>,
            transforms as Record<string, unknown> | undefined,
          );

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
          const chunks = Array.from(
            { length: Math.ceil(ids.length / 500) },
            (_, index) => ids.slice(index * 500, index * 500 + 500),
          );

          await Promise.all(
            chunks.map(async (chunk) => {
              const batch = writeBatch(db);
              for (const id of chunk) {
                batch.delete(doc(col, id));
              }
              await batch.commit();
            }),
          );

          return { count: ids.length };
        },

        async fetch(id, options) {
          const snapshot = await getDocumentWithSource(doc(col, id), options?.source);
          return maybeFrizzleDocument<TableSchema>(snapshot as never);
        },

        async fetchAll(options?: FrizzleFetchManyOptions<TableSchema>) {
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
