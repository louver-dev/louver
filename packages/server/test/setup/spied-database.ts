import { vi } from "@effect/vitest";
import { Database } from "@louver/db/database";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** Counts the `snapshots` and `queries` of the services that `provideTo` builds. */
export const spyOnDatabase = Effect.map(Database, (original) => {
  const database = { ...original };

  return {
    provideTo: <A, E, R>(service: Layer.Layer<A, E, R>) =>
      Effect.provide(
        service.pipe(Layer.provide(Layer.succeed(Database, database))),
        { local: true }
      ),
    queries: vi.spyOn(database, "select"),
    snapshots: vi.spyOn(database, "snapshot"),
  };
});
