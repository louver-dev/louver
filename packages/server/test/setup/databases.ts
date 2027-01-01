import type { Vitest } from "@effect/vitest";
import { layer as withLayer } from "@effect/vitest";
import type { ChangeSignal } from "@louver/db/change-signal";
import type { LouverDatabase } from "@louver/db/louver-database";
import { layerFromFile } from "@louver/db/test-node";
import * as Layer from "effect/Layer";

/** Runs the tests with the services on a new database in memory. */
export const onSqlite = <R, E>(
  services: Layer.Layer<R, E, ChangeSignal | LouverDatabase>,
  tests: (it: Vitest.MethodsNonLive<ChangeSignal | LouverDatabase | R>) => void
) => {
  withLayer(services.pipe(Layer.provideMerge(layerFromFile(":memory:"))), {
    excludeTestServices: true,
  })("SQLite", tests);
};
