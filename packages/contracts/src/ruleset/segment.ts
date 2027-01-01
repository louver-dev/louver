import type { Segment } from "@louver/core/ruleset/segment";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { KeySchema } from "#contracts/key.ts";
import { StoredTextSchema } from "#contracts/text/text.ts";

import { AttributeConditionSchema } from "./condition.ts";

export const KeyListSchema = Schema.Struct({
  kind: KeySchema,
  keys: Schema.Array(StoredTextSchema),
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
