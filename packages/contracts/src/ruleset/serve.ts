import type { Serve } from "@louver/core/ruleset/serve";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { findRepeats } from "#contracts/internal/repeats.ts";
import { KeySchema } from "#contracts/key.ts";

/** The weights of a rollout add up to this, so a percent has three decimals. */
export const wholeWeight = 100_000;

const isCompleteSplit = Schema.makeFilter<
  Extract<Serve, { readonly type: "rollout" }>["split"]
>((split) => {
  const total = Num.sumAll(Arr.map(split, ({ weight }) => weight));

  const repeats = findRepeats(
    Arr.map(split, ({ variant }, index) => ({
      id: variant,
      issue: `variant "${variant}" is already in this rollout`,
      path: [index, "variant"],
    }))
  );

  return total === wholeWeight
    ? repeats
    : [`weights add up to ${total}, not ${wholeWeight}`, ...repeats];
});

export const ServeSchema = modelSchema<Serve>()(
  Schema.Union([
    Schema.Struct({ type: Schema.Literal("variant"), variant: KeySchema }),
    Schema.Struct({
      type: Schema.Literal("rollout"),
      kind: KeySchema,
      split: Schema.Array(
        Schema.Struct({ variant: KeySchema, weight: Schema.Natural })
      ).check(isCompleteSplit),
    }),
  ])
);
