import { assert, it } from "@effect/vitest";
import { FlagDetailsSchema } from "@louver/contracts/project-flag";
import { Effect, Schema } from "effect";

it.effect("the default variants of a flag are among its variants", () =>
  Effect.gen(function* () {
    const { message } = yield* Schema.decodeEffect(FlagDetailsSchema)({
      clientSide: true,
      defaultVariants: { off: "gone", on: "on" },
      description: "",
      name: "Checkout",
      variants: [{ id: "on", value: true }],
    }).pipe(Effect.flip);

    assert.strictEqual(
      message,
      'variant "gone" does not exist\n  at ["defaultVariants"]["off"]'
    );
  })
);
