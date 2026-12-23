import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import type { QueryEffectHKTBase } from "drizzle-orm/effect-core/query-effect";
import type { SQLiteEffectDatabase } from "drizzle-orm/sqlite-core/effect/db";
import type { Duration, Effect } from "effect";
import { Context } from "effect";
import type { SqlError } from "effect/sql/SqlError";

import type { LouverDatabase } from "#db/louver-database.ts";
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

export class Database extends Context.Service<
  // oxlint-disable-next-line effecttsgo/class-self-mismatch -- The types of layers then name only LouverDatabase.
  LouverDatabase,
  Queries & {
    readonly tables: Tables;
    readonly transaction: <A, E, R>(
      body: Effect.Effect<A, E, R>,
      options?: { readonly timeLimit?: Duration.Input }
    ) => Effect.Effect<A, Exclude<E, SqlError>, R>;
    readonly afterCommit: <R>(
      effect: Effect.Effect<void, never, R>
    ) => Effect.Effect<void, never, R>;
    readonly expectUnique: <A, R>(
      write: Effect.Effect<A, EffectDrizzleQueryError, R>
    ) => Effect.Effect<A, UniqueViolation, R>;
  }
>()("@louver/db/database") {}
