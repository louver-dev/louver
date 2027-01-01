import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import type { QueryEffectHKTBase } from "drizzle-orm/effect-core/query-effect";
import type { SQLiteEffectDatabase } from "drizzle-orm/sqlite-core/effect/db";
import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import type * as Effect from "effect/Effect";
import type * as Migrator from "effect/sql/Migrator";
import type * as SqlError from "effect/sql/SqlError";

import type { LouverDatabase } from "./louver-database.ts";
import type { Migrations } from "./migrate.ts";
import type { tables } from "./tables.ts";
import type { UniqueViolation } from "./unique-violation.ts";

export interface QueryResult extends QueryEffectHKTBase {
  readonly error: EffectDrizzleQueryError;
  readonly context: never;
}

export type Tables = typeof tables;

export type Queries = Pick<
  SQLiteEffectDatabase<QueryResult, unknown>,
  "$count" | "delete" | "insert" | "select" | "update"
>;

/** The errors that are left after a transaction. */
export type TransactionError<E> = Exclude<
  Exclude<E, SqlError.SqlError>,
  EffectDrizzleQueryError
>;

export class Database extends Context.Service<
  // oxlint-disable-next-line effecttsgo/class-self-mismatch -- Keeps the Drizzle types out of the types of layers.
  LouverDatabase,
  Queries & {
    readonly tables: Tables;
    /** Creates the tables of another package and runs its migrations. The names of the tables and the migrations must start with `louver_`. */
    readonly addTables: <Added>(added: {
      readonly migrations: Migrations;
      readonly tables: Added;
    }) => Effect.Effect<Added, Migrator.MigrationError | SqlError.SqlError>;
    /** Runs the body in a transaction, or in the outer transaction if there is one. A failed query is a defect. */
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E, R>,
      options?: { readonly timeLimit?: Duration.Input }
    ) => Effect.Effect<A, TransactionError<E>, R>;
    /** Runs queries that all see the same state of the database, even if somebody changes it in between. Do not write in it, and do not run it in a `transaction`, because it then sees what others commit in between. A failed query is a defect. */
    readonly snapshot: <A, E, R>(
      queries: Effect.Effect<A, E, R>
    ) => Effect.Effect<A, TransactionError<E>, R>;
    readonly afterCommit: <R>(
      effect: Effect.Effect<void, never, R>
    ) => Effect.Effect<void, never, R>;
    readonly expectUnique: <A, R>(
      write: Effect.Effect<A, EffectDrizzleQueryError, R>
    ) => Effect.Effect<A, UniqueViolation, R>;
  }
>()("@louver/db/database") {}
