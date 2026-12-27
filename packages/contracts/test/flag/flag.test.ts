import { assert, it } from "@effect/vitest";
import { FlagDetailsSchema } from "@louver/contracts/flag/flag";
import { VariantsSchema } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

it.effect("the default variants of a flag are among its variants", () =>
  Effect.gen(function* () {
    const { message } = yield* Schema.decodeEffect(FlagDetailsSchema)({
      clientSide: true,
      defaultVariants: { off: "gone", on: "on" },
      description: "",
      maintainerId: null,
      name: "Checkout",
      tags: [],
      variants: [{ id: "on", value: true }],
    }).pipe(Effect.flip);

    assert.strictEqual(
      message,
      'variant "gone" does not exist\n  at ["defaultVariants"]["off"]'
    );
  })
);

const nested = (levels: number) =>
  Arr.reduce(Arr.range(1, levels), 1, (inner: Schema.Json, level) =>
    level % 2 === 0 ? [inner] : { inner }
  );

const messageFor = (levels: number) =>
  Schema.decodeEffect(VariantsSchema)([
    { id: "on", value: nested(levels) },
  ]).pipe(
    Effect.match({
      onFailure: ({ message }) => message,
      onSuccess: () => "valid",
    })
  );

it.effect("a value has at most 32 levels", () =>
  Effect.gen(function* () {
    const atLimit = yield* messageFor(32);
    const overLimit = yield* messageFor(33);

    assert.strictEqual(atLimit, "valid");

    assert.strictEqual(
      overLimit,
      'the value has more than 32 levels of objects and arrays\n  at [0]["value"]'
    );
  })
);
