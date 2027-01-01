import type { Scalar } from "./context.ts";

/** Compares a text with each text in a list. One of them has to match. `pro` does not match `Pro`. */
export type TextOperator = "contains" | "endsWith" | "startsWith";

/** Compares a number with one number. */
export type NumberOperator =
  | "greaterThan"
  | "greaterThanOrEqual"
  | "lessThan"
  | "lessThanOrEqual";

/** What an attribute has to be. `exists` accepts every value, and `in` a value from its list. */
export type AttributeTest =
  | { readonly operator: "exists" }
  | { readonly operator: "in"; readonly values: readonly Scalar[] }
  | { readonly operator: TextOperator; readonly values: readonly string[] }
  | { readonly operator: NumberOperator; readonly value: number };

/** Matches by an attribute of the user, or of another kind. */
export interface AttributeCondition {
  readonly type: "attribute";
  /** The kind in the context, such as `user`. */
  readonly kind: string;
  readonly attribute: string;
  /** Matches the others who have the attribute. With `exists`, it matches those without it. */
  readonly negate: boolean;
  readonly test: AttributeTest;
}

/** Matches everyone in a segment. */
export interface SegmentCondition {
  readonly type: "segment";
  /** The key of the segment. */
  readonly segment: string;
  /** Matches everyone who is not in the segment. */
  readonly negate: boolean;
}

/** One condition of a rule. */
export type Condition = AttributeCondition | SegmentCondition;
