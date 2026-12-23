import type { AttributeCondition } from "~/ruleset/condition.ts";

export interface KeyList {
  readonly kind: string;
  readonly keys: readonly string[];
}

export interface Segment {
  readonly included: readonly KeyList[];
  readonly excluded: readonly KeyList[];
  readonly rules: readonly {
    readonly conditions: readonly AttributeCondition[];
  }[];
}
