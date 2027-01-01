import type { AttributeCondition } from "./condition.ts";

/** The keys of some users, or of another kind. */
export interface KeyList {
  /** The kind in the context, such as `user`. */
  readonly kind: string;
  readonly keys: readonly string[];
}

export interface Segment {
  /** Always in the segment, unless `excluded` has them too. */
  readonly included: readonly KeyList[];
  /** Never in the segment. */
  readonly excluded: readonly KeyList[];
  /** One rule has to match, with all its conditions. */
  readonly rules: readonly {
    readonly conditions: readonly AttributeCondition[];
  }[];
}
