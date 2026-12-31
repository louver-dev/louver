import * as PgClient from "@effect/sql-pg/PgClient";
import type { EffectPgDatabase } from "drizzle-orm/effect-postgres/driver";
import { makeWithDefaults } from "drizzle-orm/effect-postgres/driver";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import type * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Stream from "effect/Stream";

import { migrations } from "#db/migrations/postgres.gen.ts";
import { auditEvents } from "#db/schema/postgres/audit.ts";
import {
  flagConfigs,
  flagRevisions,
  flags,
} from "#db/schema/postgres/flags.ts";
import {
  environments,
  members,
  projects,
  sdkKeys,
} from "#db/schema/postgres/projects.ts";
import {
  segmentConfigs,
  segmentRevisions,
  segments,
} from "#db/schema/postgres/segments.ts";

import { ChangeSignal, signalsInProcess } from "./change-signal.ts";
import type { AddedTables, Queries, Tables } from "./database.ts";
import { Database } from "./database.ts";
import { inReadCommitted, migratePostgres } from "./migrate.ts";
import type { SameRows } from "./same-rows.ts";
import { databaseOf } from "./service.ts";
import { beginWith } from "./transaction/begin.ts";
import { withLimitedQueries, withTimeLimit } from "./transaction/time-limit.ts";

const postgresTables = {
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

const databaseLayer = Layer.effect(
  Database,
  Effect.gen(function* () {
    const $client = yield* PgClient.PgClient;

    const drizzle = yield* makeWithDefaults({ paramsInErrors: false }).pipe(
      Effect.provideService(PgClient.PgClient, withLimitedQueries($client))
    );

    const limited = withTimeLimit($client);

    yield* migratePostgres($client, migrations);

    // SAFETY: `SameRows` proves that both schemas have the same rows. Do not use `.get()`, `.all()`, `.run()`, `.values()`, or `.limit()` on a write: `Queries` allows them, but Postgres does not have them.
    const shared = Fn.cast<
      {
        readonly db: EffectPgDatabase;
        readonly tables: SameRows<typeof postgresTables, Tables>;
      },
      { readonly db: Queries; readonly tables: Tables }
    >({ db: drizzle, tables: postgresTables });

    return databaseOf({
      ...shared,
      addTables: <Sqlite, Postgres>({
        postgres: { migrations: added, tables },
      }: AddedTables<Sqlite, Postgres>) =>
        Effect.as(
          migratePostgres($client, added),
          // SAFETY: `SameRows` proves that both schemas have the same rows.
          Fn.cast<typeof tables, Sqlite>(tables)
        ),
      client: {
        afterCommit: $client.afterCommit,
        transactionService: $client.transactionService,
        withSnapshot: Fn.flow(
          beginWith($client, "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"),
          limited
        ),
        withTransaction: Fn.flow(inReadCommitted($client), limited),
      },
    });
  })
);

const channel = "louver_changed";

const changeSignalLayer = Layer.effect(
  ChangeSignal,
  Effect.gen(function* () {
    const client = yield* PgClient.PgClient;
    const { changes, publish, publishGap } = yield* signalsInProcess;

    const forwardUntilDisconnected = Effect.gen(function* () {
      const notifications = yield* client.listen(channel);

      yield* publishGap;

      yield* Stream.fromQueue(notifications).pipe(
        Stream.runForEach(({ payload }) => publish([payload]))
      );
    }).pipe(Effect.scoped);

    const { max } = yield* client.poolStats;

    yield* max > 1
      ? forwardUntilDisconnected.pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "Lost the connection that listens for changes. Trying again in 1 second",
              cause
            )
          ),
          Effect.repeat(Schedule.spaced("1 second")),
          Effect.forkScoped
        )
      : Effect.logWarning(
          "Changes can take up to 30 seconds. To get them immediately, use a pool with at least two connections"
        );

    return {
      announce: (ids) =>
        client`select pg_notify(${channel}, id) from unnest(${ids}::text[]) as id`.pipe(
          Effect.orDie,
          Effect.asVoid
        ),
      changes,
    };
  })
);

/** Uses one connection of the pool to listen for changes. If the pool has only one connection, changes can take up to 30 seconds. */
export const layer = Layer.merge(databaseLayer, changeSignalLayer);

/** Connects to the Postgres database at the URL and creates the tables of Louver. */
export const layerFromUrl = (url: Redacted.Redacted) =>
  layer.pipe(Layer.provide(PgClient.layer({ keepAlive: "30 seconds", url })));
