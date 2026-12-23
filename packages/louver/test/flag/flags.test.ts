import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Flag, Flags } from "louver";

const checkout = Flag.boolean("checkout", { default: false });

const banner = Flag.make("banner", {
  default: "Welcome",
  schema: Schema.NullOr(Schema.String),
});

const readBoth = Effect.gen(function* () {
  const flags = yield* Flags;

  return [yield* flags.get(checkout), yield* flags.get(banner)];
});

it.effect("a test sets some flags, the others keep their default", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* readBoth, [true, "Welcome"]);
  }).pipe(
    Effect.provide(
      Flags.layerTest([
        [checkout, false],
        [checkout, true],
      ])
    )
  )
);

it.effect("null is a value like any other", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* readBoth, [false, null]);
  }).pipe(Effect.provide(Flags.layerTest([[banner, null]])))
);

it.effect(
  "a fixed value is what the app reads, whatever the schema does",
  () => {
    const limit = Flag.make("limit", {
      default: 1,
      schema: Schema.FiniteFromString,
    });

    return Effect.gen(function* () {
      const { changes, get } = yield* Flags;

      assert.strictEqual(yield* get(limit), 5);
      assert.deepStrictEqual(
        yield* Stream.runHead(changes(limit)),
        Option.some(5)
      );
    }).pipe(Effect.provide(Flags.layerTest([[limit, 5]])));
  }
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

it.live("the changes of a fixed value stay open, as in the app", () =>
  Effect.gen(function* () {
    const { changes } = yield* Flags;

    const ended = yield* Stream.runDrain(changes(checkout)).pipe(
      Effect.timeoutOption("20 millis")
    );

    assert.isTrue(Option.isNone(ended));
  }).pipe(Effect.provide(Flags.layerTest([[checkout, true]])))
);

it.effect("a fixed value has the type of its flag", () =>
  Effect.sync(() => {
    const text = "yes";

    // @ts-expect-error -- The value must be a boolean.
    const layer = Flags.layerTest([[checkout, text]]);

    assert.isDefined(layer);
  })
);
