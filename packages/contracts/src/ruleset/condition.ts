import type {
  AttributeCondition,
  Condition,
  Test,
} from "@louver/core/ruleset/condition";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { KeySchema } from "#contracts/key.ts";

import { ScalarSchema } from "./context.ts";

const TestSchema = modelSchema<Test>()(
  Schema.Union([
    Schema.Struct({ operator: Schema.Literal("exists") }),
    Schema.Struct({
      operator: Schema.Literal("in"),
      values: Schema.Array(ScalarSchema).check(Schema.isMinLength(1)),
    }),
    Schema.Struct({
      operator: Schema.Literals(["contains", "endsWith", "startsWith"]),
      values: Schema.Array(Schema.NonEmptyString).check(Schema.isMinLength(1)),
    }),
    Schema.Struct({
      operator: Schema.Literals([
        "greaterThan",
        "greaterThanOrEqual",
        "lessThan",
        "lessThanOrEqual",
      ]),
      value: Schema.Finite,
    }),
  ])
);

export const AttributeConditionSchema = modelSchema<AttributeCondition>()(
  Schema.Struct({
    type: Schema.Literal("attribute"),
    kind: KeySchema,
    attribute: Schema.NonEmptyString,
    negate: Schema.Boolean,
    test: TestSchema,
  })
);

export const ConditionSchema = modelSchema<Condition>()(
  Schema.Union([
    AttributeConditionSchema,
    Schema.Struct({
      type: Schema.Literal("segment"),
      segment: KeySchema,
      negate: Schema.Boolean,
    }),
  ])
);
