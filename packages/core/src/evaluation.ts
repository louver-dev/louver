import type { Json } from "#core/flag.ts";

export type Reason =
  | { readonly type: "off" }
  | { readonly type: "target"; readonly kind: string }
  | { readonly type: "rule"; readonly rule: string; readonly rollout: boolean }
  | { readonly type: "fallthrough"; readonly rollout: boolean }
  | { readonly type: "missingContext"; readonly kind: string };

export type Evaluation =
  | {
      readonly type: "served";
      readonly variant: string;
      readonly value: Json;
      readonly reason: Reason;
    }
  | {
      readonly type: "notServed";
      readonly error: "flagNotFound" | "variantNotFound";
    };

/** What a client gets to see: values, never rules. */
export interface ServedFlags {
  readonly version: number;
  readonly flags: Readonly<Record<string, Json>>;
}
