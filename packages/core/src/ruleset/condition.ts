import type { Scalar } from "~/ruleset/context.ts";

export type TextOperator = "contains" | "endsWith" | "startsWith";

export type NumberOperator =
  | "greaterThan"
  | "greaterThanOrEqual"
  | "lessThan"
  | "lessThanOrEqual";

export type Test =
  | { readonly operator: "exists" }
  | { readonly operator: "in"; readonly values: readonly Scalar[] }
  | { readonly operator: TextOperator; readonly values: readonly string[] }
  | { readonly operator: NumberOperator; readonly value: number };

export interface AttributeCondition {
  readonly type: "attribute";
  readonly kind: string;
  readonly attribute: string;
  readonly negate: boolean;
  readonly test: Test;
}

export interface SegmentCondition {
  readonly type: "segment";
  readonly segment: string;
  readonly negate: boolean;
}

export type Condition = AttributeCondition | SegmentCondition;
