import { assert, describe, it } from "@effect/vitest";
import { RulesetUpdateSchema } from "@louver/contracts/ruleset/ruleset";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import { readUpdate } from "@louver/core/ruleset/read-update";
import { applyUpdate, updateBetween } from "@louver/core/ruleset/update";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { ContextSchema, validRuleset } from "#test/setup/arbitraries.ts";
import { DamageSchema, damageTo } from "#test/setup/damage.ts";

const constRefused = Fn.constant("refused");

const nothing = { flags: {}, segments: {}, version: 0 };

const encodeUpdate = Schema.encodeEffect(
  Schema.fromJsonString(RulesetUpdateSchema)
);

const JsonTextSchema = Schema.fromJsonString(Schema.Json);
const encodeJson = Schema.encodeEffect(JsonTextSchema);
const decodeJson = Schema.decodeEffect(JsonTextSchema);

describe(readUpdate, () => {
  it.effect.prop(
    "reads everything that a server sends",
    { after: validRuleset, before: validRuleset },
    ({ after, before }) =>
      Effect.gen(function* () {
        const sent = yield* encodeUpdate(updateBetween(before, after));

        const arrived: unknown = yield* decodeJson(sent);

        assert.deepStrictEqual<unknown>(readUpdate(sent), arrived);
      })
  );

  it.effect.prop(
    "refuses an update with damage if it could make a flag fail",
    { context: ContextSchema, damage: DamageSchema, ruleset: validRuleset },
    ({ context, damage, ruleset }) =>
      Effect.gen(function* () {
        const sent = yield* encodeJson(
          damageTo({ ...ruleset, removed: { flags: [], segments: [] } }, damage)
        );

        const update = yield* Effect.option(
          Effect.try({ catch: constRefused, try: () => readUpdate(sent) })
        );

        const after = Option.match(update, {
          onNone: () => nothing,
          onSome: (accepted) => applyUpdate(nothing, accepted),
        });

        assert.doesNotThrow(() => {
          evaluateClientSide(after, context);

          Record.map(after.flags, (_, key) => evaluate(after, key, context));
        });
      }),
    { arbitrary: { runs: 1000 } }
  );
});
