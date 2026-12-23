import type {
  AttributeCondition,
  Condition,
  Test,
} from "@louver/core/condition";
import * as Schema from "effect/Schema";

import { KeySchema } from "#contracts/key.ts";
import { ScalarSchema } from "#contracts/model/context.ts";
import { modelSchema } from "#contracts/model/model-schema.ts";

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
