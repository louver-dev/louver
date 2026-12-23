import type { Serve } from "@louver/core/serve";
import * as Schema from "effect/Schema";

import { KeySchema } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";
import { findRepeats } from "#contracts/model/repeats.ts";

const totalWeight = 100_000;

const isCompleteSplit = Schema.makeFilter<
  Extract<Serve, { readonly type: "rollout" }>["split"]
>((split) => {
  const total = split.reduce((sum, { weight }) => sum + weight, 0);

  const repeats = findRepeats(
    split.map(({ variant }, index) => ({
      id: variant,
      issue: `variant "${variant}" is already in this rollout`,
      path: [index, "variant"],
    }))
  );

  return total === totalWeight
    ? repeats
    : [`weights add up to ${total}, not ${totalWeight}`, ...repeats];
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
