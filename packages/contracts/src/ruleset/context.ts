import type {
  ContextEntry,
  EvaluationContext,
} from "@louver/core/ruleset/context";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { recordByKey } from "#contracts/key.ts";

export const ScalarSchema = Schema.Union([
  Schema.Boolean,
  Schema.Finite,
  Schema.String,
]);

const ContextEntrySchema = modelSchema<ContextEntry>()(
  Schema.StructWithRest(Schema.Struct({ key: Schema.NonEmptyString }), [
    Schema.Record(
      Schema.String,
      Schema.Union([ScalarSchema, Schema.Array(ScalarSchema)])
    ),
  ]).check(Schema.isPropertyNames(Schema.NonEmptyString))
);

export const EvaluationContextSchema = ContextEntrySchema.pipe(
  recordByKey,
  modelSchema<EvaluationContext>()
);
