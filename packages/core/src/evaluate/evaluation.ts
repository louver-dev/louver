import type { Json } from "../ruleset/flag.ts";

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

/** The flags that Louver sends to a client. They contain values, but no rules. */
export interface ServedFlags {
  readonly flags: Readonly<Record<string, Json>>;
}
