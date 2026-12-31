import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as SqlClient from "effect/sql/SqlClient";

import { migrations } from "#db/migrations/sqlite.gen.ts";
import { auditEvents } from "#db/schema/sqlite/audit.ts";
import { flagConfigs, flagRevisions, flags } from "#db/schema/sqlite/flags.ts";
import {
  environments,
  members,
  projects,
  sdkKeys,
} from "#db/schema/sqlite/projects.ts";
import {
  segmentConfigs,
  segmentRevisions,
  segments,
} from "#db/schema/sqlite/segments.ts";

import { layerInProcess } from "./change-signal.ts";
import type { Queries } from "./database.ts";
import { Database } from "./database.ts";
import { migrateSqlite } from "./migrate.ts";
import { onCommitOfOthers } from "./other-connections.ts";
import { databaseOf } from "./service.ts";
import { beginWith } from "./transaction/begin.ts";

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
