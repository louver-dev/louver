import * as SqliteClient from "@effect/sql-sqlite-node/SqliteClient";
import { assert, describe, it } from "@effect/vitest";
import type { SavedFlags } from "@louver/core/saved";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Order from "effect/Order";
import type * as SqlClient from "effect/sql/SqlClient";
import * as TestClock from "effect/testing/TestClock";

import { Flags, color, editor, startServer } from "#test/setup/app.ts";
import { createFile, withDrizzle, withEffectSql } from "#test/setup/sqlite.ts";

const words = Arr.makeBy(15, (index) => `${index + 10}`);

const thenOthersLoad = Effect.tap(() => Effect.sleep("5 millis"));

const watch = <E, R>(
  save: (next: SavedFlags) => Effect.Effect<boolean, E, R>
) => {
  let hasRefused = false;

  return {
    hasRefused: () => hasRefused,
    save: (next: SavedFlags) =>
      Effect.tap(save(next), (isStored) =>
        Effect.sync(() => {
          hasRefused ||= !isStored;
        })
      ),
  };
};

const addAtOnce = Effect.fnUntraced(function* <E>(
  server: Layer.Layer<typeof Flags.Changes.Identifier, E>
) {
  yield* Effect.forEach(
    words,
    (word) =>
      Flags.Changes.pipe(
        Effect.flatMap(({ as }) =>
          as(editor).changeFlag(color, (flag) => ({
            ...flag,
            tags: [...flag.tags, word],
          }))
        ),
        Effect.provide(server, { local: true })
      ),
    { concurrency: 5 }
  );

  const { flags, version } = yield* Flags.Changes.pipe(
    Effect.flatMap(({ as }) => as(editor).read),
    Effect.provide(server)
  );

  return { tags: Arr.sort(flags["color"]?.tags ?? [], Order.String), version };
});

describe("changes of several servers at the same time in a SQLite file", () => {
  it.effect("all arrive with Effect SQL", () =>
    Effect.gen(function* () {
      const connection = yield* createFile;

      const { hasRefused, save } = watch(withEffectSql.save);

      const result = yield* Flags.layer({
        database: {
          load: thenOthersLoad(withEffectSql.load),
          save,
        },
      }).pipe(Layer.provide(connection), addAtOnce);

      assert.deepStrictEqual(result, { tags: words, version: 15 });

      assert.isTrue(hasRefused());
    }).pipe(TestClock.withLive)
  );

  it.effect("all arrive with Drizzle", () =>
    Effect.gen(function* () {
      const connection = yield* createFile;

      const { hasRefused, save } = watch(withDrizzle.save);

      const result = yield* Flags.layer({
        database: {
          load: thenOthersLoad(withDrizzle.load),
          save,
        },
      }).pipe(Layer.provide(connection), addAtOnce);

      assert.deepStrictEqual(result, { tags: words, version: 15 });

      assert.isTrue(hasRefused());
    }).pipe(TestClock.withLive)
  );
});

const warningOf = <E>(
  load: Effect.Effect<
    unknown,
    E,
    SqlClient.SqlClient | SqliteClient.SqliteClient
  >
) => {
  const logs: string[] = [];

  const logger = Logger.make((entry) => {
    logs.push(Logger.formatLogFmt.log(entry));
  });

  return Effect.gen(function* () {
    const { refresh } = yield* startServer({
      load,
      save: () => Effect.succeed(true),
    });

    yield* refresh;

    return logs[0];
  }).pipe(
    Effect.provide([
      Logger.layer([logger]),
      SqliteClient.layer({ filename: ":memory:" }),
    ])
  );
};

describe("the warning about a SQLite file without the table", () => {
  it.effect("has the error of the database with Effect SQL", () =>
    Effect.gen(function* () {
      const warning = yield* warningOf(withEffectSql.load);

      assert.include(warning, "Caused by effect/sql/SqlError");

      assert.include(warning, "Error with the code ERR_SQLITE_ERROR");
    })
  );

  it.effect("has the error of the database with Drizzle", () =>
    Effect.gen(function* () {
      const warning = yield* warningOf(withDrizzle.load);

      assert.include(warning, "Caused by EffectDrizzleQueryError");

      assert.include(warning, "Error with the code ERR_SQLITE_ERROR");
    })
  );
});
