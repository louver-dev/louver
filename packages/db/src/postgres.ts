import * as PgClient from "@effect/sql-pg/PgClient";
import type { InferInsertModel, InferSelectModel, Table } from "drizzle-orm";
import type { EffectPgDatabase } from "drizzle-orm/effect-postgres/driver";
import { makeWithDefaults } from "drizzle-orm/effect-postgres/driver";
import type { Redacted } from "effect";
import { Effect, Layer, Schedule, Stream } from "effect";
import { cast } from "effect/Function";

import { ChangeSignal, makeSignals } from "#db/change-signal.ts";
import type { Queries, Tables } from "#db/database.ts";
import { Database } from "#db/database.ts";
import { inReadCommitted, migratePostgres } from "#db/migrate.ts";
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
import { makeDatabase } from "#db/service.ts";

const postgresTables = {
  auditEvents,
  environments,
  flagConfigs,
  flagRevisions,
  flags,
  members,
  projects,
  sdkKeys,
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

const databaseLayer = Layer.effect(
  Database,
  Effect.gen(function* () {
    const drizzle = yield* makeWithDefaults();
    const { $client } = drizzle;

    yield* migratePostgres($client, migrations);

    // SAFETY: `PostgresTables` compares the rows of both schemas. `Queries` still allows `.get()`, `.all()`, `.run()`, `.values()` and `.limit()` on writes, which Postgres does not have. The semguard rule `query-runs-on-both-databases` reports them, but not on a query that comes from a function.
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

const channel = "louver_environment_changed";

const changeSignalLayer = Layer.effect(
  ChangeSignal,
  Effect.gen(function* () {
    const client = yield* PgClient.PgClient;
    const { changes, publish, publishGap } = yield* makeSignals;

    const forwardUntilDisconnected = Effect.gen(function* () {
      const notifications = yield* client.listen(channel);
      yield* publishGap;
      yield* Stream.fromQueue(notifications).pipe(
        Stream.runForEach(({ payload }) => publish([payload]))
      );
    }).pipe(Effect.scoped);

    const { max } = yield* client.poolStats;

    yield* max < 2
      ? Effect.logWarning(
          "Changes arrive late, because listening for them needs a pool of at least two connections"
        )
      : forwardUntilDisconnected.pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning(
              "The listener for changes lost its connection",
              cause
            )
          ),
          Effect.repeat(Schedule.spaced("1 second")),
          Effect.forkScoped
        );

    return {
      announce: (environmentIds) =>
        client`select pg_notify(${channel}, id) from unnest(${environmentIds}::text[]) as id`.pipe(
          Effect.orDie,
          Effect.asVoid
        ),
      changes,
    };
  })
);

/** Keeps one connection of the pool to listen for changes. A client with a single connection does not listen. */
export const layer = Layer.merge(databaseLayer, changeSignalLayer);

export const layerFromUrl = (url: Redacted.Redacted) =>
  layer.pipe(Layer.provide(PgClient.layer({ keepAlive: "30 seconds", url })));
