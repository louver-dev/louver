import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import type { QueryEffectHKTBase } from "drizzle-orm/effect-core/query-effect";
import type { SQLiteEffectDatabase } from "drizzle-orm/sqlite-core/effect/db";
import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import type * as Effect from "effect/Effect";
import type * as Migrator from "effect/sql/Migrator";
import type * as SqlError from "effect/sql/SqlError";

import type { LouverDatabase } from "#db/louver-database.ts";
import type { Migrations } from "#db/migrate.ts";
import type { SameRows } from "#db/same-rows.ts";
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
import type { UniqueViolation } from "#db/unique-violation.ts";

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

export class Database extends Context.Service<
  // oxlint-disable-next-line effecttsgo/class-self-mismatch -- Keeps the Drizzle types out of the types of layers.
  LouverDatabase,
  Queries & {
    readonly tables: Tables;
    /** Creates the tables of another package and runs its migrations. The names of the tables and the migrations must start with `louver_`. */
    readonly addTables: <Sqlite, Postgres>(
      added: AddedTables<Sqlite, Postgres>
    ) => Effect.Effect<Sqlite, Migrator.MigrationError | SqlError.SqlError>;
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E, R>,
      options?: { readonly timeLimit?: Duration.Input }
    ) => Effect.Effect<A, Exclude<E, SqlError.SqlError>, R>;
    readonly afterCommit: <R>(
      effect: Effect.Effect<void, never, R>
    ) => Effect.Effect<void, never, R>;
    readonly expectUnique: <A, R>(
      write: Effect.Effect<A, EffectDrizzleQueryError, R>
    ) => Effect.Effect<A, UniqueViolation, R>;
  }
>()("@louver/db/database") {}
