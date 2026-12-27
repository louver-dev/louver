import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { assert, it, layer as withLayer } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { Flag, Flags } from "@louver/effect";
import { Management } from "@louver/effect/management";
import * as Louver from "@louver/effect/postgres";
import * as Sqlite from "@louver/effect/sqlite/node";
import { Name } from "@louver/effect/text";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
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
  turnOnExceptForAda,
} from "./setup/shop.ts";

it.live("a change in the database reaches the app without a restart", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const before = yield* flags.get(color);
    const ref = yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");

    yield* turnOnExceptForAda(ref);

    yield* awaitValue(flags.changes(color), "blue");

    const ofAda = yield* flags
      .get(color)
      .pipe(Flags.withContext({ user: { key: "ada" } }));

    assert.strictEqual(before, "grey");

    const afterChange = yield* flags.get(color);

    assert.strictEqual(afterChange, "blue");

    assert.strictEqual(ofAda, "red");
  }).pipe(Effect.provide(App))
);

const inMemory = SqliteClient.layer({ filename: ":memory:" });

it.live.each([
  { from: "files", open: () => Sqlite.layer({ file: ":memory:" }) },
  {
    from: "clients",
    open: () => Layer.provide(Sqlite.layerFromClient(), Layer.fresh(inMemory)),
  },
])("two apps with their own $from do not share flags", ({ open }) =>
  Effect.gen(function* () {
    const checkout = Flag.boolean("checkout");
    const memoMap = yield* Layer.makeMemoMap;
    const scope = yield* Effect.scope;

    const build = (app: ReturnType<typeof open>) =>
      Layer.buildWithMemoMap(app, memoMap, scope);

    const Shop = open();
    const shopContext = yield* build(Shop);
    const again = yield* build(Shop);
    const blogContext = yield* build(open());

    yield* Management.turnOn(checkout).pipe(
      Effect.andThen(awaitValue(Flags.changes(checkout), true)),
      Effect.provideContext(shopContext)
    );

    const ofBlog = yield* Effect.gen(function* () {
      const { flags, projects } = yield* Management;
      const all = yield* projects.list;

      return yield* Effect.forEach(all, ({ id }) => flags.list(id), {
        concurrency: 1,
      });
    }).pipe(Effect.provideContext(blogContext));

    assert.deepStrictEqual(ofBlog, [[]]);

    assert.strictEqual(
      Context.get(again, Management),
      Context.get(shopContext, Management)
    );
  }).pipe(Effect.scoped)
);

it.live("an app starts although another environment has the name", () =>
  Effect.gen(function* () {
    const keys = { environment: "production", project: "shop" };
    const { environmentByKey, environments } = yield* Management;
    const { environmentId, projectId } = yield* environmentByKey(keys);

    yield* environments.rename({
      environmentId,
      projectId,
      name: Name.make("Staging"),
    });

    yield* environmentByKey({ ...keys, environment: "staging" });

    const bothEnvironments = yield* environments.list(projectId);

    assert.deepStrictEqual(
      Arr.map(bothEnvironments, ({ key, name }) => [key, name]),
      [
        ["production", "Staging"],
        ["staging", "staging 2"],
      ]
    );
  }).pipe(Effect.provide(Sqlite.layer({ file: ":memory:" })))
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

    const inUpperCase = yield* flags.get(upperCase);

    assert.strictEqual(inUpperCase, "RED");

    const fromBrokenSchema = yield* flags.get(broken);

    assert.strictEqual(fromBrokenSchema, "GREY");

    const asBoolean = yield* flags.get(
      Flag.boolean("color", { default: true })
    );

    assert.isTrue(asBoolean);

    const warnings = Arr.filter(lines, (line) =>
      Str.includes(line, "does not match")
    );

    assert.strictEqual(warnings.length, 1);
  }).pipe(Effect.provide(Layer.merge(App, Lines)));
});

it.live("a stream skips a change that leaves the value as it was", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const seen = yield* Ref.make<readonly string[]>([]);
    const ref = yield* createColor({ clientSide: false });

    yield* awaitValue(flags.changes(color), "red");

    yield* flags.changes(color).pipe(
      Stream.tap((value) => Ref.update(seen, (values) => [...values, value])),
      Stream.runDrain,
      Effect.forkScoped
    );

    const other = Flag.boolean("other", { default: true });

    yield* Management.turnOff(other);

    yield* awaitValue(flags.changes(other), false);

    yield* turnOnExceptForAda(ref);

    yield* awaitValue(
      seen.pipe(
        Ref.get,
        Stream.fromEffectRepeat,
        Stream.map((values) => values.at(-1))
      ),
      "blue"
    );

    const seenColors = yield* Ref.get(seen);

    assert.deepStrictEqual(seenColors, ["red", "blue"]);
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

    yield* turnOnExceptForAda(ref);

    yield* TestClock.adjust("5 seconds");

    yield* TestClock.withLive(awaitValue(flags.changes(color), "blue"));

    assert.strictEqual(inTheGap, "red");
  }).pipe(Effect.provide(App))
);

it.live("a page only gets the values made for clients", () =>
  Effect.gen(function* () {
    const flags = yield* Flags;
    const ref = yield* createColor({ clientSide: true });

    yield* Management.turnOn(Flag.boolean("server-only"));

    yield* turnOnExceptForAda(ref);

    yield* awaitValue(flags.changes(color), "blue");

    const shown = yield* flags.forClient;

    const ofAda = yield* flags.forClient.pipe(
      Flags.withContext({ user: { key: "ada" } })
    );

    assert.deepStrictEqual(shown.flags, { color: "blue" });

    assert.deepStrictEqual(ofAda.flags, { color: "red" });
  }).pipe(Effect.provide(App))
);

it.effect.each([
  { options: { project: "My Shop" }, setting: "project", value: "My Shop" },
  { options: { environment: "" }, setting: "environment", value: "" },
])("an app names the $setting that is not a key", (invalid) =>
  Effect.gen(function* () {
    const cause = yield* Sqlite.layer({
      ...invalid.options,
      file: ":memory:",
    }).pipe(Layer.build, Effect.scoped, Effect.sandbox, Effect.flip);

    assert.include(
      Cause.pretty(cause),
      `The ${invalid.setting} "${invalid.value}" is not valid. Use 1 to 128 letters, digits, dots, underscores or hyphens`
    );
  })
);

withLayer(PostgresDatabase.layer, {
  excludeTestServices: true,
  timeout: "2 minutes",
})((onServer) => {
  onServer.effect("processes that start at once share one environment", () =>
    Effect.gen(function* () {
      const { url } = yield* PostgresDatabase;

      const start = Effect.flatMap(Management, ({ environmentByKey }) =>
        environmentByKey(shop)
      ).pipe(
        Effect.provide(Louver.layer({ ...shop, url: Config.succeed(url) }), {
          local: true,
        })
      );

      const found = yield* Effect.all([start, start, start, start], {
        concurrency: "unbounded",
      });

      const ids = new Set(Arr.map(found, ({ environmentId }) => environmentId));

      assert.strictEqual(ids.size, 1);
    })
  );

  onServer.effect("calls at the same time all change the flag", () =>
    Effect.gen(function* () {
      const { url } = yield* PostgresDatabase;
      const checkout = Flag.boolean("checkout");

      yield* Effect.all(
        Arr.map(Arr.range(1, 5), (percent) =>
          Management.turnOn(checkout, { percent })
        ),
        { concurrency: "unbounded", discard: true }
      ).pipe(
        Effect.andThen(Management.turnOn(checkout)),
        Effect.andThen(awaitValue(Flags.changes(checkout), true)),
        Effect.provide(Louver.layer({ ...shop, url: Config.succeed(url) }))
      );
    })
  );
});
