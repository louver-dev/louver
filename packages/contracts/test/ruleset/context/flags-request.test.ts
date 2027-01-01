import { assert, describe, it } from "@effect/vitest";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { readFlagsRequest } from "@louver/core/ruleset/flags-request";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";

import { DamageSchema, damageTo } from "#test/setup/damage.ts";

const FlagsRequestSchema = Schema.Struct({
  context: EvaluationContextSchema,
  sdkKey: Schema.String,
});

const decode = Schema.decodeUnknownResult(FlagsRequestSchema);
const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Json));

describe("a request for flags", () => {
  it.effect.prop(
    "is fine for core exactly when the schema accepts it",
    { damage: DamageSchema, request: FlagsRequestSchema },
    ({ damage, request: { context, sdkKey } }) =>
      Effect.forEach(
        [{ context, sdkKey }, damageTo({ context, sdkKey }, damage)],
        (body) =>
          Effect.map(toJson(body), (text) => {
            const read = Result.try(() => readFlagsRequest(text));

            assert.strictEqual(
              Result.isSuccess(read),
              Result.isSuccess(decode(body))
            );
          }),
        { concurrency: 1 }
      )
  );

  it.effect.each([
    { context: { user: { key: "" } }, what: "an empty key" },
    { context: { user: { "": 1, key: "ada" } }, what: "an empty name" },
    { context: { "my team": { key: "shop" } }, what: "a kind with a space" },
  ])("cannot have $what", ({ context }) =>
    Effect.gen(function* () {
      const body = { context, sdkKey: "any" };
      const text = yield* toJson(body);

      assert.isTrue(Result.isFailure(decode(body)));

      assert.isTrue(Result.isFailure(Result.try(() => readFlagsRequest(text))));
    })
  );
});
