import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as SqlClient from "effect/sql/SqlClient";

import { migrations } from "#db/migrations/sqlite.gen.ts";

import { layerInProcess } from "./change-signal.ts";
import type { Queries } from "./database.ts";
import { Database } from "./database.ts";
import { migrateSqlite } from "./migrate.ts";
import { onCommitOfOthers } from "./other-connections.ts";
import { databaseOf } from "./service.ts";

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
            addTables: (added) =>
              Effect.as(
                migrateSqlite(db.$client, added.migrations, sharedConnection),
                added.tables
              ),
            db,
          })
        )
      )
    )
  );
