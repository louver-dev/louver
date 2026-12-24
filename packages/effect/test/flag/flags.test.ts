import { assert, expectTypeOf, it } from "@effect/vitest";
import { Flag, Flags } from "@louver/effect";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

const checkout = Flag.boolean("checkout", { default: false });

const banner = Flag.make("banner", {
  default: "Welcome",
  schema: Schema.NullOr(Schema.String),
});

const limit = Flag.make("limit", {
  default: 1,
  schema: Schema.FiniteFromString,
});

it.effect("a test sets some flags, the others keep their default", () =>
  Effect.gen(function* () {
    const { get } = yield* Flags;

    assert.isTrue(yield* get(checkout));

    assert.isNull(yield* get(banner));

    assert.strictEqual(yield* get(limit), 1);
  }).pipe(
    Effect.provide(
      Flags.layerTest([
        [checkout, false],
        [checkout, true],
        [banner, null],
      ])
    )
  )
);

it.effect("a test sees the values that a page would get", () =>
  Effect.gen(function* () {
    const { forClient } = yield* Flags;

    assert.deepStrictEqual(yield* forClient, { flags: { checkout: true } });
  }).pipe(
    Effect.provide(
      Flags.layerTest([
        [checkout, true],
        [Flag.make("views", { default: 0n, schema: Schema.BigInt }), 1n],
      ])
    )
  )
);

it.effect("a read has the type of the values or the schema of its flag", () =>
  Effect.gen(function* () {
    const { get } = yield* Flags;

    const theme = Flag.oneOf("theme", {
      default: "light",
      values: ["light", "dark"],
    });

    const columns = yield* get(
      Flag.oneOf("columns", { default: 1, values: [1, 2] })
    );

    expectTypeOf(yield* get(theme)).toEqualTypeOf<"dark" | "light">();

    expectTypeOf(columns).toEqualTypeOf<1 | 2>();

    expectTypeOf(yield* get(banner)).toEqualTypeOf<string | null>();

    expectTypeOf(yield* get(limit)).toEqualTypeOf<number>();
  }).pipe(Effect.provide(Flags.layerTest([])))
);

it.live("the changes of a fixed value have it and stay open", () =>
  Effect.gen(function* () {
    const { changes } = yield* Flags;

    const ended = yield* Stream.runDrain(changes(limit)).pipe(
      Effect.timeoutOption("20 millis")
    );

    assert.deepStrictEqual(
      yield* Stream.runHead(changes(limit)),
      Option.some(5)
    );

    assert.isTrue(Option.isNone(ended));
  }).pipe(Effect.provide(Flags.layerTest([[limit, 5]])))
);

it.effect("a fixed value has the type of its flag", () =>
  Effect.sync(() => {
    const text = "yes";

    // @ts-expect-error -- The value must be a boolean.
    const layer = Flags.layerTest([[checkout, text]]);

    assert.isDefined(layer);
  })
);
