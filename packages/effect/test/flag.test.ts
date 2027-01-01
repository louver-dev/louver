import { assert, describe, expectTypeOf, it } from "@effect/vitest";
import type { FlagDefinition } from "@louver/core/definition";
import * as Flag from "@louver/effect/Flag";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { Flags, checkout, createMemory, editor } from "#test/setup/app.ts";

const limit = Flag.make("limit", {
  default: 1,
  schema: Schema.FiniteFromString,
});

const banner = Flag.make("banner", {
  default: "Welcome",
  schema: Schema.NullOr(Schema.String),
});

const views = Flag.make("views", { default: 0n, schema: Schema.BigInt });

const size = Flag.make("limit", {
  default: "0",
  schema: Schema.String.check(
    Schema.makeFilter((digits: string) => BigInt(digits) > 0n)
  ),
});

const readSaved = Effect.fnUntraced(
  function* <Value>(flag: FlagDefinition<Value>, saved: Schema.Json) {
    const { get } = yield* Flags;
    const { as } = yield* Flags.Changes;
    const sameKey = Flag.make(flag.key, { default: null, schema: Schema.Json });

    yield* as(editor).serve(sameKey, saved);

    return yield* get(flag);
  },
  Effect.provide(Flags.layer(createMemory()))
);

describe("a flag with a schema", () => {
  it.effect.each([
    { saved: "20", value: 20 },
    { saved: "many", value: 1 },
    { saved: 20, value: 1 },
  ])("reads $saved as $value", ({ saved, value }) =>
    Effect.gen(function* () {
      const read = yield* readSaved(limit, saved);

      assert.strictEqual(read, value);
    })
  );

  it.effect("has its default value if the schema throws", () =>
    Effect.gen(function* () {
      const good = yield* readSaved(size, "20");
      const bad = yield* readSaved(size, "many");

      assert.deepStrictEqual([good, bad], ["20", "0"]);
    })
  );

  it.effect("can have a fixed value of each type in a test", () =>
    Effect.gen(function* () {
      const { forClient, get } = yield* Flags;
      const bannerValue = yield* get(banner);
      const viewsValue = yield* get(views);
      const served = yield* forClient();

      expectTypeOf(bannerValue).toEqualTypeOf<string | null>();

      assert.isNull(bannerValue);

      assert.strictEqual(viewsValue, 1n);

      assert.deepStrictEqual(served, { flags: { banner: null } });
    }).pipe(
      Effect.provide(
        Flags.layerTest([
          [banner, null],
          [views, 1n],
        ])
      )
    )
  );

  it("refuses a fixed value of another type", () => {
    // @ts-expect-error This is a text and not a boolean.
    const layer = Flags.layerTest([[checkout, "yes"]]);

    assert.isDefined(layer);
  });
});
