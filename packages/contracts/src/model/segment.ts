import type { Segment } from "@louver/core/segment";
import * as Schema from "effect/Schema";

import { KeySchema } from "#contracts/key.ts";
import { AttributeConditionSchema } from "#contracts/model/condition.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";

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
