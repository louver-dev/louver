import { UserIdSchema } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import type { LouverDatabase } from "@louver/db/louver-database";
import type { BetterAuthOptions } from "better-auth";
import type {
  AdapterFactoryConfig,
  CleanedWhere,
  CustomAdapter,
  DBTransactionAdapter,
} from "better-auth/adapters";
import { createAdapterFactory } from "better-auth/adapters";
import { APIError } from "better-auth/api";
import { and, asc, desc, eq, getColumns, inArray, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { AuthTables } from "#auth/auth-tables.ts";
import { inTransaction } from "#auth/session/outer-call.ts";
import {
  callBetterAuth,
  requestRunner,
} from "#auth/session/request-context.ts";

import { filterBy, findNamed, rowFor } from "./table-lookup.ts";

type Query<
  Method extends Exclude<keyof CustomAdapter, "createSchema" | "options">,
> = Parameters<NonNullable<CustomAdapter[Method]>>[0];

type RowTypedByCaller = Pick<
  CustomAdapter,
  "consumeOne" | "findMany" | "findOne" | "incrementOne" | "update"
>;

const hasUser = Schema.is(Schema.Struct({ userId: UserIdSchema }));

class DuplicateRow extends Schema.TaggedError<
  DuplicateRow,
  { readonly brand: unique symbol }
>()("DuplicateRow", { code: Schema.Literal("23505") }) {}

const makeBelongsToNobody = Effect.gen(function* () {
  const db = yield* Database;
  const { users } = yield* AuthTables;

  return Effect.fnUntraced(function* (row: Query<"create">["data"]) {
    return (
      hasUser(row) && (yield* db.$count(users, eq(users.id, row.userId))) === 0
    );
  });
});

const makeQueries = Effect.gen(function* () {
  const db = yield* Database;
  const tables: Readonly<Record<string, SQLiteTable>> = yield* AuthTables;
  const belongsToNobody = yield* makeBelongsToNobody;

  const resolve = Effect.fnUntraced(function* ({
    model,
    where = [],
  }: {
    readonly model: string;
    readonly where?: readonly CleanedWhere[] | undefined;
  }) {
    const table = yield* findNamed(tables, model);

    return {
      columns: getColumns(table),
      filter: yield* filterBy(table, where),
      table,
    };
  });

  const resolveFirst = Effect.fnUntraced(function* (query: Query<"delete">) {
    const { columns, filter, table } = yield* resolve(query);
    const id = yield* findNamed(columns, "id");
    const first = db.select({ id }).from(table).where(filter).limit(1);

    return { columns, table, filter: and(filter, inArray(id, first)) };
  });

  return {
    count: Effect.fnUntraced(function* (query: Query<"count">) {
      const { filter, table } = yield* resolve(query);

      return yield* db.$count(table, filter);
    }),

    create: Effect.fnUntraced(function* ({ data, model }: Query<"create">) {
      const { columns, table } = yield* resolve({ model });
      const row = yield* rowFor(table, data);

      return yield* db
        .insert(table)
        .values(row)
        .returning(columns)
        .pipe(
          db.expectUnique,
          Effect.catchTag(
            "UniqueViolation",
            () => new DuplicateRow({ code: "23505" })
          ),
          Effect.catchDefect((defect) =>
            belongsToNobody(data).pipe(
              Effect.catchCause(() => Effect.die(defect)),
              Effect.flatMap((isRemoved) =>
                isRemoved
                  ? Effect.fail(
                      new APIError("UNAUTHORIZED", {
                        message: "This user does not exist any more",
                      })
                    )
                  : Effect.die(defect)
              )
            )
          )
        );
    }),

    delete: Effect.fnUntraced(function* (query: Query<"delete">) {
      const { columns, filter, table } = yield* resolve(query);

      return yield* db.delete(table).where(filter).returning(columns);
    }),

    deleteFirst: Effect.fnUntraced(function* (query: Query<"delete">) {
      const { columns, filter, table } = yield* resolveFirst(query);

      return yield* db.delete(table).where(filter).returning(columns);
    }),

    select: Effect.fnUntraced(function* ({
      limit,
      offset = 0,
      sortBy,
      ...query
    }: Query<"findMany">) {
      const { columns, filter, table } = yield* resolve(query);

      const order = yield* Effect.forEach(
        sortBy === undefined ? [] : [sortBy],
        ({ direction, field }) =>
          Effect.map(
            findNamed(columns, field),
            direction === "asc" ? asc : desc
          ),
        { concurrency: 1 }
      );

      return yield* db
        .select()
        .from(table)
        .where(filter)
        .orderBy(...order)
        .limit(limit)
        .offset(offset);
    }),

    update: Effect.fnUntraced(function* ({
      update,
      ...query
    }: Query<"updateMany">) {
      const { columns, filter, table } = yield* resolve(query);
      const row = yield* rowFor(table, update);

      return yield* db.update(table).set(row).where(filter).returning(columns);
    }),

    updateFirst: Effect.fnUntraced(function* ({
      increment,
      set = {},
      ...query
    }: Query<"incrementOne">) {
      const { columns, filter, table } = yield* resolveFirst(query);
      const row = yield* rowFor(table, set);

      const counters = yield* Effect.all(
        Record.map(increment, (delta, field) =>
          Effect.map(
            findNamed(columns, field),
            (column) => sql`coalesce(${column}, 0) + ${delta}`
          )
        ),
        { concurrency: 1 }
      );

      return yield* db
        .update(table)
        .set({ ...row, ...counters })
        .where(filter)
        .returning(columns);
    }),
  };
});

const first = <A, E>(rows: Effect.Effect<readonly A[], E>) =>
  Effect.map(rows, (found) => Option.getOrNull(Arr.head(found)));

const makeAdapter = Effect.gen(function* () {
  const queries = yield* makeQueries;
  const run = yield* requestRunner();

  const read = <A, E>(
    { model: table }: { readonly model: string },
    rows: Effect.Effect<A, E>
  ) => rows.pipe(inTransaction({ isWrite: false, table }), run);

  const save = <A, E>(
    { model: table }: { readonly model: string },
    rows: Effect.Effect<A, E>
  ) => rows.pipe(inTransaction({ isWrite: true, table }), run);

  const rowTypedByCaller = {
    consumeOne: (query: Query<"consumeOne">) =>
      save(query, first(queries.deleteFirst(query))),
    findMany: (query: Query<"findMany">) => read(query, queries.select(query)),
    findOne: ({ model, where }: Query<"findOne">) =>
      read({ model }, first(queries.select({ limit: 1, model, where }))),
    incrementOne: (query: Query<"incrementOne">) =>
      save(query, first(queries.updateFirst(query))),
    update: ({ update, ...query }: Query<"updateMany">) =>
      save(
        query,
        first(queries.updateFirst({ ...query, increment: {}, set: update }))
      ),
  };

  return {
    // SAFETY: The caller of these methods chooses the row type. Each method returns a row from the table of the model, and Better Auth converts it to that type.
    ...Fn.cast<typeof rowTypedByCaller, RowTypedByCaller>(rowTypedByCaller),
    count: (query) => read(query, queries.count(query)),
    create: (query) =>
      save(
        query,
        Effect.map(queries.create(query), ([row]) => ({
          ...query.data,
          ...row,
        }))
      ),
    delete: (query) =>
      query.where.length === 0
        ? Promise.resolve()
        : save(query, Effect.asVoid(queries.delete(query))),
    deleteMany: (query) =>
      save(query, Effect.map(queries.delete(query), Arr.length)),
    updateMany: (query) =>
      save(query, Effect.map(queries.update(query), Arr.length)),
  } satisfies CustomAdapter;
});

const makeDatabase = (
  adapter: Effect.Success<typeof makeAdapter>,
  transaction: AdapterFactoryConfig["transaction"]
) =>
  createAdapterFactory({
    adapter: () => adapter,
    config: { transaction, adapterId: "louver", usePlural: true },
  });

const runJoined = <A>(
  options: BetterAuthOptions,
  body: (joined: DBTransactionAdapter) => Promise<A>
) =>
  makeAdapter.pipe(
    Effect.flatMap((adapter) =>
      callBetterAuth(() => body(makeDatabase(adapter, false)(options)))
    ),
    Effect.scoped
  );

/** The database adapter for Better Auth. It uses the connection and the transactions of Louver. */
export const betterAuthDatabase = Effect.gen(function* () {
  const db = yield* Database;
  const adapter = yield* makeAdapter;

  const run = yield* requestRunner<AuthTables | LouverDatabase>();

  return (options: BetterAuthOptions) =>
    makeDatabase(adapter, (body) =>
      db
        .transaction(runJoined(options, body))
        .pipe(inTransaction({ isWrite: true }), run)
    )(options);
});
