import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as SqlClient from "effect/sql/SqlClient";

import { beginWith } from "./begin.ts";
import { layerInProcess } from "./change-signal.ts";
import type { Queries } from "./database.ts";
import { Database } from "./database.ts";
import { migrateSqlite } from "./migrate.ts";
import { migrations } from "./migrations/sqlite.gen.ts";
import { onCommitOfOthers } from "./other-connections.ts";
import { auditEvents } from "./schema/sqlite/audit.ts";
import { flagConfigs, flagRevisions, flags } from "./schema/sqlite/flags.ts";
import {
  environments,
  members,
  projects,
  sdkKeys,
} from "./schema/sqlite/projects.ts";
import {
  segmentConfigs,
  segmentRevisions,
  segments,
} from "./schema/sqlite/segments.ts";
import { databaseOf } from "./service.ts";

const tables = {
  auditEvents,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  members,
  projects,
  sdkKeys,
  segmentConfigs,
  segmentRevisions,
  segments,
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
    makeDrizzle.pipe(
      Effect.map(({ $client }) =>
        layerInProcess((publishGap) =>
          sharedConnection === undefined
            ? onCommitOfOthers($client, publishGap)
            : Effect.void
        )
      ),
      Layer.unwrap
    ),
    Layer.effect(
      Database,
      makeDrizzle.pipe(
        Effect.tap(({ $client }) =>
          migrateSqlite($client, migrations, sharedConnection)
        ),
        Effect.map((db) =>
          databaseOf({
            addTables: ({ sqlite }) =>
              Effect.as(
                migrateSqlite(db.$client, sqlite.migrations, sharedConnection),
                sqlite.tables
              ),
            client: {
              afterCommit: db.$client.afterCommit,
              transactionService: db.$client.transactionService,
              withSnapshot: beginWith(db.$client, "BEGIN"),
              withTransaction: db.$client.withTransaction,
            },
            db,
            tables,
          })
        )
      )
    )
  );
