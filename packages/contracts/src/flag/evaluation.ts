import type { Evaluation, Reason } from "@louver/core/evaluation";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";

const ReasonSchema = modelSchema<Reason>()(
  Schema.Union([
    Schema.Struct({ type: Schema.Literal("off") }),
    Schema.Struct({ type: Schema.Literal("target"), kind: Schema.String }),
    Schema.Struct({
      type: Schema.Literal("rule"),
      rule: Schema.String,
      rollout: Schema.Boolean,
    }),
    Schema.Struct({
      type: Schema.Literal("fallthrough"),
      rollout: Schema.Boolean,
    }),
    Schema.Struct({
      type: Schema.Literal("missingContext"),
      kind: Schema.String,
    }),
  ])
);

/** The variant that a flag serves to a context, and why. */
export const ServedVariantSchema = modelSchema<
  Extract<Evaluation, { readonly type: "served" }>
>()(
  Schema.Struct({
    type: Schema.Literal("served"),
    variant: Schema.String,
    value: Schema.Json,
    reason: ReasonSchema,
  })
);
