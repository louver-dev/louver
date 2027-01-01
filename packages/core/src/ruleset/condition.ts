import type { Scalar } from "./context.ts";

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
  /** The kind in the context, such as `user`. */
  readonly kind: string;
  readonly attribute: string;
  /** Matches the others who have the attribute. With `exists`, it matches those without it. */
  readonly negate: boolean;
  readonly test: Test;
}

export interface SegmentCondition {
  readonly type: "segment";
  readonly segment: string;
  readonly negate: boolean;
}

export type Condition = AttributeCondition | SegmentCondition;
