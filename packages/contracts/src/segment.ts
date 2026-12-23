import type { Segment } from "@louver/core/segment";
import { Schema } from "effect";

import { AttributeConditionSchema } from "#contracts/condition.ts";
import { KeySchema } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model.ts";

export const KeyListSchema = Schema.Struct({
  kind: KeySchema,
  keys: Schema.Array(Schema.NonEmptyString),
});

export const SegmentSchema = modelSchema<Segment>()(
  Schema.Struct({
    included: Schema.Array(KeyListSchema),
    excluded: Schema.Array(KeyListSchema),
    rules: Schema.Array(
      Schema.Struct({ conditions: Schema.Array(AttributeConditionSchema) })
    ),
  })
);
