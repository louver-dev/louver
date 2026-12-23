import { assert, it, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { PostgresServer } from "@louver/db/test-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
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

it.live("an app hears once about a value that does not match", () => {
  const lines: string[] = [];

  const Lines = Logger.layer([
    Logger.map(Logger.formatJson, (line) => {
      lines.push(line);
    }),
  ]);

  return Effect.gen(function* () {
    const flags = yield* Flags;
    const wrong = Flag.boolean("color", { default: true });

    yield* createColor({ clientSide: false });
    yield* awaitValue(flags.changes(color), "red");
    yield* flags.get(wrong);
    yield* flags.get(wrong);

    const warnings = lines.filter((line) => line.includes("does not match"));

    assert.strictEqual(warnings.length, 1);
  }).pipe(Effect.provide(Layer.merge(App, Lines)));
});

it.live("a stream skips a change that leaves the value as it was", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const { createBooleanFlag } = yield* Management;
    const seen = yield* Ref.make<readonly string[]>([]);
    const ref = yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");

    yield* flags.changes(color).pipe(
      Stream.tap((value) => Ref.update(seen, (values) => [...values, value])),
      Stream.runDrain,
      Effect.forkScoped
    );

    const other = Flag.boolean("other", { default: true });

    yield* createBooleanFlag({ key: other.key, projectId: ref.projectId });
    yield* awaitValue(flags.changes(other), false);
    yield* turnOn(ref);
    yield* awaitValue(
      Stream.fromEffectRepeat(Ref.get(seen)).pipe(
        Stream.map((values) => values.at(-1))
      ),
      "blue"
    );

    assert.deepStrictEqual(yield* Ref.get(seen), ["red", "blue"]);
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.effect("an app follows its environment again after a gap in a restore", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const { environments } = yield* Management;
    const { insert, select, tables } = yield* Database;
    const ref = yield* createColor({ clientSide: false });
    const rows = yield* select().from(tables.environments);

    yield* awaitValue(flags.changes(color), "red");
    yield* environments.delete(ref);
    yield* TestClock.adjust("10 seconds");

    const inTheGap = yield* flags.get(color);

    yield* insert(tables.environments).values(rows);
    yield* turnOn(ref);
    yield* TestClock.adjust("5 seconds");
    yield* TestClock.withLive(awaitValue(flags.changes(color), "blue"));

    assert.strictEqual(inTheGap, "red");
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
    yield* turnOn(yield* createColor({ clientSide: true }));
    yield* awaitValue(flags.changes(color), "blue");

    const shown = yield* flags.forClient;

    const ofAda = yield* flags.forClient.pipe(
      Effect.provideService(FlagContext, { user: { key: "ada" } })
    );

    assert.deepStrictEqual(hidden.flags, {});
    assert.deepStrictEqual(shown.flags, { color: "blue" });
    assert.deepStrictEqual(ofAda.flags, { color: "red" });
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
