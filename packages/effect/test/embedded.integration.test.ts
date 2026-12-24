import { assert, it, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { PostgresServer } from "@louver/db/test-postgres";
import { Flag, FlagContext, Flags } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Postgres from "@louver/effect/postgres";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import {
  App,
  awaitValue,
  color,
  createColor,
  shop,
  turnOn,
} from "./setup/shop.ts";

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

const upperCase = Flag.make("color", {
  default: "GREY",
  schema: Schema.String.pipe(
    Schema.decode({
      decode: SchemaGetter.transform((value: string) => Str.toUpperCase(value)),
      encode: SchemaGetter.passthrough(),
    })
  ),
});

const broken = Flag.make("color", {
  default: "GREY",
  schema: Schema.String.pipe(
    Schema.decode({
      decode: SchemaGetter.transform(() => {
        throw new Error("no color");
      }),
      encode: SchemaGetter.passthrough(),
    })
  ),
});

it.live("an app has the default for a value that it cannot read", () => {
  const lines: string[] = [];

  const Lines = Logger.layer([
    Logger.map(Logger.formatJson, (line) => {
      lines.push(line);
    }),
  ]);

  return Effect.gen(function* () {
    const flags = yield* Flags;

    yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");

    assert.strictEqual(yield* flags.get(upperCase), "RED");

    assert.strictEqual(yield* flags.get(broken), "GREY");

    assert.isTrue(yield* flags.get(Flag.boolean("color", { default: true })));

    const warnings = Arr.filter(lines, (line) =>
      Str.includes(line, "does not match")
    );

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
      seen.pipe(
        Ref.get,
        Stream.fromEffectRepeat,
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
    const { createBooleanFlag } = yield* Management;
    const ref = yield* createColor({ clientSide: true });

    yield* createBooleanFlag({ key: "server-only", projectId: ref.projectId });

    yield* turnOn(ref);

    yield* awaitValue(flags.changes(color), "blue");

    const shown = yield* flags.forClient;

    const ofAda = yield* flags.forClient.pipe(
      Effect.provideService(FlagContext, { user: { key: "ada" } })
    );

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

      const ids = new Set(Arr.map(found, ({ environmentId }) => environmentId));

      assert.strictEqual(ids.size, 1);
    })
  );
});
