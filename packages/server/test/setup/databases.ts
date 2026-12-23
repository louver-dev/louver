import type { Vitest } from "@effect/vitest";
import { layer as withLayer } from "@effect/vitest";
import type { Database } from "@louver/db/database";
import { layerFromFile } from "@louver/db/node";
import { layerFromUrl } from "@louver/db/postgres";
import { PostgresServer } from "@louver/db/postgres-test-server";
import { Effect, Layer } from "effect";

const Postgres = Layer.unwrap(
  Effect.map(PostgresServer, (urlOf) =>
    layerFromUrl(urlOf("postgres", "postgres"))
  )
).pipe(Layer.provide(PostgresServer.layer));

export const onEachDatabase = <R, E>(
  services: Layer.Layer<R, E, Database>,
  tests: (it: Vitest.MethodsNonLive<Database | R>) => void
) => {
  const options = { excludeTestServices: true, timeout: "2 minutes" } as const;

  withLayer(
    services.pipe(Layer.provideMerge(layerFromFile(":memory:"))),
    options
  )("SQLite", tests);
  withLayer(services.pipe(Layer.provideMerge(Postgres)), options)(
    "Postgres",
    tests
  );
};
