import type {
  ContextEntry,
  EvaluationContext,
} from "@louver/core/ruleset/context";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { recordByKey } from "#contracts/key.ts";
import { isStorable } from "#contracts/text/text.ts";

export const ScalarSchema = Schema.Union([
  Schema.Boolean,
  Schema.Finite,
  Schema.String,
]);

/** A value in a rule. A `jsonb` column of Postgres refuses NUL characters and broken Unicode, so a rule cannot have them. An attribute of a user can. */
export const StoredScalarSchema = Schema.Union([
  Schema.Boolean,
  Schema.Finite,
  Schema.String.check(isStorable),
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
