import { assert, describe, expectTypeOf, it } from "@effect/vitest";
import * as Flag from "@louver/effect/Flag";
import type * as LouverError from "@louver/effect/LouverError";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import {
  Flags,
  checkout,
  color,
  createMemory,
  editor,
} from "#test/setup/app.ts";
import { StagingFlags } from "#test/setup/staging.ts";

const mistakes = Effect.gen(function* () {
  const { as } = yield* Flags.Changes;

  // @ts-expect-error The default value is not in the list.
  Flag.oneOf("theme", { default: "blue", values: ["light", "dark"] });

  // @ts-expect-error The flag has no such value.
  yield* as(editor).serve(color, 3);

  // @ts-expect-error Only a flag with true and false can be on.
  yield* as(editor).turnOn(color);

  // @ts-expect-error Nobody knows who changes the flag.
  yield* as().turnOn(checkout);

  // @ts-expect-error This role does not exist.
  yield* as({ id: "17", role: "owner" }).turnOn(checkout);
});

const server = {
  sdkKey: Config.Redacted("LOUVER_KEY"),
  url: "https://louver.example.com",
};

const withRefresh = { ...server, refreshSeconds: 5 };

const wrongLayers = () => [
  // @ts-expect-error The flags come either from a database or from a server.
  Flags.layer({ ...server, ...createMemory() }),
  // @ts-expect-error A server sends each change at once.
  Flags.layer(withRefresh),
  // @ts-expect-error The SDK key is missing.
  Flags.layer({ url: server.url }),
  // @ts-expect-error The key is a secret, so it has to be redacted.
  Flags.layer({ ...server, sdkKey: Config.String("LOUVER_KEY") }),
];

describe("the service of an app", () => {
  it.effect("keeps the flags of each environment apart", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const staging = yield* StagingFlags;
      const { as } = yield* StagingFlags.Changes;

      yield* as(editor).turnOn(checkout);

      const values = yield* Effect.all(
        [flags.get(checkout), staging.get(checkout)],
        { concurrency: 1 }
      );

      assert.deepStrictEqual(values, [false, true]);
    }).pipe(
      Effect.provide([
        Flags.layer(createMemory()),
        StagingFlags.layer(createMemory()),
      ])
    )
  );

  it.effect("sends a page only the flags that browsers can read", () =>
    Effect.gen(function* () {
      const { forClient } = yield* Flags;
      const { as } = yield* Flags.Changes;
      const people = as(editor);

      yield* people.turnOn(checkout, { users: ["ada"] });

      yield* people.serve(color, "red");

      yield* people.changeFlag(checkout, (flag) => ({
        ...flag,
        clientSide: true,
      }));

      const served = yield* forClient({ user: { key: "ada" } });

      assert.deepStrictEqual(served, { flags: { checkout: true } });
    }).pipe(Effect.provide(Flags.layer(createMemory())))
  );

  it.effect.each([Number.NaN, -1])(
    "does not start with a `refreshSeconds` of %s",
    (refreshSeconds) =>
      Effect.gen(function* () {
        const defect = yield* Flags.pipe(
          Effect.provide(Flags.layer({ ...createMemory(), refreshSeconds })),
          Effect.catchDefect(Effect.succeed)
        );

        assert.instanceOf(defect, RangeError);
      })
  );

  it("names every error that an app has to handle, and every service that it has to provide", () => {
    const { layer } = Flags;

    const sql = layer({
      database: {
        load: FileSystem.FileSystem.pipe(Effect.as(null)),
        save: () => Path.Path.pipe(Effect.as(true)),
      },
    });

    type Changes = ReturnType<(typeof Flags.Changes)["Service"]["as"]>;

    type Common =
      | LouverError.DamagedFlags
      | LouverError.DatabaseFailed
      | LouverError.Forbidden
      | LouverError.InvalidChange
      | LouverError.NeverSaved;

    expectTypeOf<Effect.Error<ReturnType<Changes["turnOn"]>>>().toEqualTypeOf<
      Common | LouverError.RulesWouldBeLost
    >();

    expectTypeOf<
      Effect.Error<ReturnType<Changes["turnOff"]>>
    >().toEqualTypeOf<Common>();

    expectTypeOf<Effect.Error<Changes["read"]>>().toEqualTypeOf<
      LouverError.DamagedFlags | LouverError.DatabaseFailed
    >();

    expectTypeOf<Layer.Services<typeof sql>>().toEqualTypeOf<
      FileSystem.FileSystem | Path.Path
    >();

    expectTypeOf<Layer.Error<typeof sql>>().toBeNever();

    const remote = layer(server);

    expectTypeOf(remote).toEqualTypeOf<
      Layer.Layer<Flags, Config.ConfigError>
    >();

    assert.isDefined([mistakes, wrongLayers]);
  });
});

describe("`withContext`", () => {
  it.effect(
    "names the user of a request, and a call can name another one",
    () =>
      Effect.gen(function* () {
        const flags = yield* Flags;
        const { as } = yield* Flags.Changes;
        const people = as(editor);

        yield* people.turnOn(checkout, { users: ["ada"] });

        yield* people.changeFlag(checkout, (flag) => ({
          ...flag,
          clientSide: true,
        }));

        const request = Effect.all(
          {
            first: flags.changes(checkout).pipe(Stream.runHead),
            named: flags.get(checkout, { user: { key: "bob" } }),
            served: flags.forClient(),
            value: flags.get(checkout),
          },
          { concurrency: 1 }
        );

        const requests = yield* Effect.all(
          [
            request.pipe(Flags.withContext({ user: { key: "ada" } })),
            request.pipe(Flags.withContext({ user: { key: "bob" } })),
            request,
          ],
          { concurrency: "unbounded" }
        );

        const forOthers = {
          first: Option.some(false),
          named: false,
          served: { flags: { checkout: false } },
          value: false,
        };

        assert.deepStrictEqual(requests, [
          {
            first: Option.some(true),
            named: false,
            served: { flags: { checkout: true } },
            value: true,
          },
          forOthers,
          forOthers,
        ]);
      }).pipe(Effect.provide(Flags.layer(createMemory())))
  );

  it.effect("does not name the user of another service", () =>
    Effect.gen(function* () {
      const { get } = yield* StagingFlags;
      const { as } = yield* StagingFlags.Changes;

      yield* as(editor).turnOn(checkout, { users: ["ada"] });

      const value = yield* get(checkout).pipe(
        Flags.withContext({ user: { key: "ada" } })
      );

      assert.isFalse(value);
    }).pipe(Effect.provide(StagingFlags.layer(createMemory())))
  );
});

describe("`layerTest`", () => {
  it.effect("has a stream with the fixed value that stays open", () =>
    Effect.gen(function* () {
      const { changes } = yield* Flags;
      const values: string[] = [];

      const fiber = yield* changes(color).pipe(
        Stream.runForEach((value) =>
          Effect.sync(() => {
            values.push(value);
          })
        ),
        Effect.forkChild
      );

      yield* TestClock.adjust("1 hour");

      assert.deepStrictEqual(values, ["red"]);

      assert.isUndefined(fiber.pollUnsafe());
    }).pipe(Effect.provide(Flags.layerTest([[color, "red"]])))
  );

  it.effect(
    "returns the last value of a flag, and the default for the others",
    () =>
      Effect.gen(function* () {
        const { forClient, get } = yield* Flags;

        const values = yield* Effect.all([get(checkout), get(color)], {
          concurrency: 1,
        });

        const served = yield* forClient();

        assert.deepStrictEqual(values, [true, "grey"]);

        assert.deepStrictEqual(served, { flags: { checkout: true } });
      }).pipe(
        Effect.provide(
          Flags.layerTest([
            [checkout, false],
            [checkout, true],
          ])
        )
      )
  );
});
