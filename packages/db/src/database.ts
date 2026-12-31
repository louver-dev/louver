import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import type { QueryEffectHKTBase } from "drizzle-orm/effect-core/query-effect";
import type { SQLiteEffectDatabase } from "drizzle-orm/sqlite-core/effect/db";
import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import type * as Effect from "effect/Effect";
import type * as Migrator from "effect/sql/Migrator";
import type * as SqlError from "effect/sql/SqlError";

import type { auditEvents } from "#db/schema/sqlite/audit.ts";
import type {
  flagConfigs,
  flagRevisions,
  flags,
} from "#db/schema/sqlite/flags.ts";
import type {
  environments,
  members,
  projects,
  sdkKeys,
} from "#db/schema/sqlite/projects.ts";
import type {
  segmentConfigs,
  segmentRevisions,
  segments,
} from "#db/schema/sqlite/segments.ts";

import type { LouverDatabase } from "./louver-database.ts";
import type { Migrations } from "./migrate.ts";
import type { SameRows } from "./same-rows.ts";
import type { UniqueViolation } from "./unique-violation.ts";

export interface QueryResult extends QueryEffectHKTBase {
  readonly error: EffectDrizzleQueryError;
  readonly context: never;
}

export interface Tables {
  readonly auditEvents: typeof auditEvents;
  readonly environments: typeof environments;
  readonly flagConfigs: typeof flagConfigs;
  readonly flagRevisions: typeof flagRevisions;
  readonly flags: typeof flags;
  readonly members: typeof members;
  readonly projects: typeof projects;
  readonly sdkKeys: typeof sdkKeys;
  readonly segmentConfigs: typeof segmentConfigs;
  readonly segmentRevisions: typeof segmentRevisions;
  readonly segments: typeof segments;
}

export type Queries = Pick<
  SQLiteEffectDatabase<QueryResult, unknown>,
  "$count" | "delete" | "insert" | "select" | "update"
>;

export interface AddedTables<Sqlite, Postgres> {
  readonly postgres: {
    readonly migrations: Migrations;
    readonly tables: Postgres & SameRows<Postgres, Sqlite>;
  };
  readonly sqlite: {
    readonly migrations: Migrations;
    readonly tables: Sqlite;
  };
}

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
    readonly addTables: <Sqlite, Postgres>(
      added: AddedTables<Sqlite, Postgres>
    ) => Effect.Effect<Sqlite, Migrator.MigrationError | SqlError.SqlError>;
    /** Runs the body in a transaction, or in the outer transaction if there is one. A failed query is a defect. On Postgres, a `timeLimit` of more than one minute has no effect. */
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
