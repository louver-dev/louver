import type { Vitest } from "@effect/vitest";
import { layer as withLayer } from "@effect/vitest";
import type { ChangeSignal } from "@louver/db/change-signal";
import type { LouverDatabase } from "@louver/db/louver-database";
import { layerFromFile } from "@louver/db/node";
import { layerFromUrl } from "@louver/db/postgres";
import { PostgresServer } from "@louver/db/test-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

const Postgres = Layer.unwrap(
  Effect.map(PostgresServer, ({ urlOf }) =>
    layerFromUrl(urlOf("postgres", "postgres"))
  )
).pipe(Layer.provideMerge(PostgresServer.layer));

const onDatabase =
  <P, Failure>(name: string, database: Layer.Layer<P, Failure>) =>
  <R, E>(
    services: Layer.Layer<R, E, P>,
    tests: (it: Vitest.MethodsNonLive<P | R>) => void
  ) => {
    withLayer(services.pipe(Layer.provideMerge(database)), {
      excludeTestServices: true,
      timeout: "2 minutes",
    })(name, tests);
  };

export const onSqlite = onDatabase("SQLite", layerFromFile(":memory:"));

export const onPostgres = onDatabase("Postgres", Postgres);

export const onEachDatabase = <R, E>(
  services: Layer.Layer<R, E, ChangeSignal | LouverDatabase>,
  tests: (it: Vitest.MethodsNonLive<ChangeSignal | LouverDatabase | R>) => void
) => {
  onSqlite(services, tests);
  onPostgres(services, tests);
};
