import { assert, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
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
  }).pipe(Effect.provide(Flags.layerTest([[checkout, true]])))
);

it.effect("null is a value like any other", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* readBoth, [false, null]);
  }).pipe(Effect.provide(Flags.layerTest([[banner, null]])))
);

it.effect("a value of another type never reaches the app", () =>
  Effect.gen(function* () {
    assert.deepStrictEqual(yield* readBoth, [false, "Welcome"]);
  }).pipe(
    Effect.provide(
      Flags.layerTest([
        [Flag.make("checkout", { default: "", schema: Schema.String }), "yes"],
        [Flag.boolean("banner", { default: false }), true],
      ])
    )
  )
);
