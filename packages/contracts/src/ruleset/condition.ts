import type {
  AttributeCondition,
  AttributeTest,
  Condition,
} from "@louver/core/ruleset/condition";
import * as Schema from "effect/Schema";

import { modelSchema } from "#contracts/internal/model-schema.ts";
import { KeySchema } from "#contracts/key.ts";
import { StoredTextSchema } from "#contracts/text/text.ts";

import { StoredScalarSchema } from "./context.ts";

const TestSchema = modelSchema<AttributeTest>()(
  Schema.Union([
    Schema.Struct({ operator: Schema.Literal("exists") }),
    Schema.Struct({
      operator: Schema.Literal("in"),
      values: Schema.Array(StoredScalarSchema).check(Schema.isMinLength(1)),
    }),
    Schema.Struct({
      operator: Schema.Literals(["contains", "endsWith", "startsWith"]),
      values: Schema.Array(StoredTextSchema).check(Schema.isMinLength(1)),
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
    attribute: StoredTextSchema,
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
