import { assert, it } from "@effect/vitest";
import { Effect, Option, Schema, Stream } from "effect";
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
