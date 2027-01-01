import { assert, describe, it } from "@effect/vitest";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

const decodeContext = Schema.decodeUnknownEffect(EvaluationContextSchema);

describe(EvaluationContextSchema, () => {
  it.effect(
    "accepts several kinds with free attribute names and any text",
    () =>
      Effect.gen(function* () {
        const context = {
          device: { "a\0b": "a\0b", key: "a\0b" },
          organization: { key: "ü 1" },
          user: {
            "Plan name": "pro",
            age: 30,
            groups: ["a", 1, true],
            key: "u1",
          },
        };

        const accepted = yield* decodeContext(context);

        assert.deepStrictEqual(accepted, context);
      })
  );

  it.effect.each<[string, unknown, string]>([
    ["an empty key", { user: { key: "" } }, '["user"]["key"]'],
    ["no key", { user: { plan: "pro" } }, '["user"]["key"]'],
    ["an empty attribute name", { user: { "": 1, key: "u1" } }, '["user"][""]'],
    [
      "a nested attribute",
      { user: { plan: { seats: 1 }, key: "u1" } },
      '["user"]["plan"]',
    ],
    ["an invalid kind", { "a b": { key: "u1" } }, '["a b"]'],
  ])("rejects %s", ([, context, place]) =>
    Effect.gen(function* () {
      const { message } = yield* Effect.flip(decodeContext(context));

      assert.include(message, `at ${place}`);
    })
  );
});
