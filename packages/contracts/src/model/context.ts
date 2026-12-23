import type { ContextEntry, EvaluationContext } from "@louver/core/context";
import * as Schema from "effect/Schema";

import { recordByKey } from "#contracts/key.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";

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

export const EvaluationContextSchema = modelSchema<EvaluationContext>()(
  recordByKey(ContextEntrySchema)
);
