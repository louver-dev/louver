import * as PgClient from "@effect/sql-pg/PgClient";
import type { InferInsertModel, InferSelectModel, Table } from "drizzle-orm";
import type { EffectPgDatabase } from "drizzle-orm/effect-postgres/driver";
import { makeWithDefaults } from "drizzle-orm/effect-postgres/driver";
import type { Redacted } from "effect";
import { Effect, Layer } from "effect";
import { cast } from "effect/Function";

import type { Queries, Tables } from "#db/database.ts";
import { Database } from "#db/database.ts";
import { inReadCommitted, migratePostgres } from "#db/migrate.ts";
import { migrations } from "#db/migrations/postgres.gen.ts";
import {
  auditEvents,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  projects,
} from "#db/schema/postgres.ts";
import { makeDatabase } from "#db/service.ts";

const postgresTables = {
  auditEvents,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  projects,
};

type Rows<Schema> = {
  [Name in keyof Schema]: Schema[Name] extends Table
    ? {
        readonly insert: InferInsertModel<Schema[Name]>;
        readonly select: InferSelectModel<Schema[Name]>;
      }
    : never;
};

type SameRows<Left, Right> = [Left] extends [Right]
  ? [Right] extends [Left]
    ? true
    : false
  : false;

type PostgresTables =
  SameRows<Rows<typeof postgresTables>, Rows<Tables>> extends true
    ? typeof postgresTables
    : "rows differ between SQLite and Postgres";

export const layer = Layer.effect(
  Database,
  Effect.gen(function* () {
    const drizzle = yield* makeWithDefaults();
    const { $client } = drizzle;

    yield* migratePostgres($client, migrations);

    // SAFETY: `PostgresTables` compares the rows of both schemas. `Queries` still allows `.get()`, `.all()`, `.run()`, `.values()` and `.limit()` on writes, which Postgres does not have, so every query needs a test on Postgres.
    const shared = cast<
      { readonly db: EffectPgDatabase; readonly tables: PostgresTables },
      { readonly db: Queries; readonly tables: Tables }
    >({ db: drizzle, tables: postgresTables });

    return makeDatabase({
      ...shared,
      client: {
        afterCommit: $client.afterCommit,
        transactionService: $client.transactionService,
        withTransaction: inReadCommitted($client),
      },
    });
  })
);

export const layerFromUrl = (url: Redacted.Redacted) =>
  layer.pipe(Layer.provide(PgClient.layer({ url })));
