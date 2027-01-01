import { assert, describe, expectTypeOf, it } from "@effect/vitest";
import { Flag } from "@louver/effect";
import type {
  DamagedFlags,
  DatabaseFailed,
  Forbidden,
  InvalidChange,
  NeverSaved,
  RulesWouldBeLost,
} from "@louver/effect/errors";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import type * as Layer from "effect/Layer";
import * as Path from "effect/Path";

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
      | DamagedFlags
      | DatabaseFailed
      | Forbidden
      | InvalidChange
      | NeverSaved;

    expectTypeOf<Effect.Error<ReturnType<Changes["turnOn"]>>>().toEqualTypeOf<
      Common | RulesWouldBeLost
    >();

    expectTypeOf<
      Effect.Error<ReturnType<Changes["turnOff"]>>
    >().toEqualTypeOf<Common>();

    expectTypeOf<Effect.Error<Changes["read"]>>().toEqualTypeOf<
      DamagedFlags | DatabaseFailed
    >();

    expectTypeOf<Layer.Services<typeof sql>>().toEqualTypeOf<
      FileSystem.FileSystem | Path.Path
    >();

    expectTypeOf<Layer.Error<typeof sql>>().toBeNever();

    assert.isDefined(mistakes);
  });
});

describe("`layerTest`", () => {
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
