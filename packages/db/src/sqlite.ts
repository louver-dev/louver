import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as SqlClient from "effect/sql/SqlClient";

import { layerInProcess } from "#db/change-signal.ts";
import type { Queries } from "#db/database.ts";
import { Database } from "#db/database.ts";
import { migrateSqlite } from "#db/migrate.ts";
import { migrations } from "#db/migrations/sqlite.gen.ts";
import { auditEvents } from "#db/schema/sqlite/audit.ts";
import { flagConfigs, flagRevisions, flags } from "#db/schema/sqlite/flags.ts";
import {
  environments,
  members,
  projects,
  sdkKeys,
} from "#db/schema/sqlite/projects.ts";
import { makeDatabase } from "#db/service.ts";

const tables = {
  auditEvents,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  members,
  projects,
  sdkKeys,
};

export const sqliteLayer = <R>(
  makeDrizzle: Effect.Effect<
    Queries & { readonly $client: SqlClient.SqlClient },
    never,
    R
  >,
  sharedConnection?: WeakKey
) =>
  Layer.provideMerge(
    layerInProcess,
    Layer.effect(
      Database,
      makeDrizzle.pipe(
        Effect.tap(({ $client }) =>
          migrateSqlite($client, migrations, sharedConnection)
        ),
        Effect.map((db) =>
          makeDatabase({
            addTables: ({ sqlite }) =>
              Effect.as(
                migrateSqlite(db.$client, sqlite.migrations, sharedConnection),
                sqlite.tables
              ),
            client: db.$client,
            db,
            tables,
          })
        )
      )
    )
  );
