import { assert, it, layer as withLayer } from "@effect/vitest";
import { PostgresServer } from "@louver/db/postgres-test-server";
import { Effect, Layer } from "effect";
import { FlagContext, Flags } from "louver";
import * as Embedded from "louver/embedded";
import { Management } from "louver/management";
import * as Postgres from "louver/postgres";
import * as Sqlite from "louver/sqlite/node";

import {
  awaitValue,
  color,
  createColor,
  findShop,
  shop,
  turnOn,
} from "./setup/shop.ts";

const App = Embedded.layer(shop).pipe(
  Layer.provideMerge(Management.layer),
  Layer.provideMerge(Sqlite.layerFromFile(":memory:"))
);

it.live("a change in the database reaches the app without a restart", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const before = yield* flags.get(color);
    const ref = yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");
    yield* turnOn(ref);
    yield* awaitValue(flags.changes(color), "blue");

    const ofAda = yield* flags
      .get(color)
      .pipe(Effect.provideService(FlagContext, { user: { key: "ada" } }));

    assert.strictEqual(before, "grey");
    assert.strictEqual(yield* flags.get(color), "blue");
    assert.strictEqual(ofAda, "red");
  }).pipe(Effect.provide(App))
);

it.live("a page only gets the values made for clients", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const { flagId, projectId } = yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");

    const hidden = yield* flags.forClient;
    const management = yield* Management;

    yield* management.flags.delete({ flagId, projectId });
    yield* awaitValue(flags.changes(color), "grey");
    yield* createColor({ clientSide: true });
    yield* awaitValue(flags.changes(color), "red");

    const shown = yield* flags.forClient;

    assert.deepStrictEqual(hidden.flags, {});
    assert.deepStrictEqual(shown.flags, { color: "red" });
  }).pipe(Effect.provide(App))
);

withLayer(PostgresServer.layer, {
  excludeTestServices: true,
  timeout: "2 minutes",
})((onServer) => {
  onServer.effect("processes that start at once share one environment", () =>
    Effect.gen(function* () {
      const { urlOf } = yield* PostgresServer;
      const database = Postgres.layerFromUrl(urlOf("postgres", "postgres"));

      const start = Layer.build(
        Layer.fresh(
          Embedded.layer(shop).pipe(Layer.provide(Layer.fresh(database)))
        )
      );

      yield* Effect.all([start, start, start, start], {
        concurrency: "unbounded",
      });

      const { environmentId } = yield* findShop.pipe(
        Effect.provide(Management.layer.pipe(Layer.provide(database)))
      );

      assert.isNotEmpty(environmentId);
    })
  );
});
