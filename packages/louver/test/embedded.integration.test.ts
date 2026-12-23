import { assert, it, layer as withLayer } from "@effect/vitest";
import { PostgresServer } from "@louver/db/postgres-test-server";
import { Effect, Layer, Schema, SchemaGetter } from "effect";
import { Flag, FlagContext, Flags } from "louver";
import * as Embedded from "louver/embedded";
import { Management } from "louver/management";
import * as Postgres from "louver/postgres";
import * as Sqlite from "louver/sqlite/node";

import { awaitValue, color, createColor, shop, turnOn } from "./setup/shop.ts";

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

const upperCase = (transform: (value: string) => string) =>
  Flag.make("color", {
    default: "GREY",
    schema: Schema.String.pipe(
      Schema.decode({
        decode: SchemaGetter.transform(transform),
        encode: SchemaGetter.passthrough(),
      })
    ),
  });

it.live("an app has the default for a value that its schema cannot read", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;

    const broken = upperCase(() => {
      throw new Error("no color");
    });

    yield* createColor({ clientSide: false });
    yield* awaitValue(flags.changes(color), "red");

    assert.strictEqual(
      yield* flags.get(upperCase((value) => value.toUpperCase())),
      "RED"
    );
    assert.strictEqual(yield* flags.get(broken), "GREY");
    assert.isTrue(yield* flags.get(Flag.boolean("color", { default: true })));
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

      const start = Effect.flatMap(Management, ({ environmentByKey }) =>
        environmentByKey(shop)
      ).pipe(
        Effect.provide(
          Management.layer.pipe(
            Layer.provide(Postgres.layerFromUrl(urlOf("postgres", "postgres")))
          ),
          { local: true }
        )
      );

      const found = yield* Effect.all([start, start, start, start], {
        concurrency: "unbounded",
      });

      const ids = new Set(found.map(({ environmentId }) => environmentId));

      assert.strictEqual(ids.size, 1);
    })
  );
});
