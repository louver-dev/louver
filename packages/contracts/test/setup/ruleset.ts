import { RulesetSchema } from "@louver/contracts/ruleset/ruleset";
import type { Flag } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const decodeRuleset = Schema.decodeUnknownEffect(RulesetSchema, {
  errors: "all",
  onExcessProperty: "error",
});

export const on = { type: "variant", variant: "on" } satisfies Serve;

export const rollout = (...split: readonly (readonly [string, number])[]) =>
  ({
    kind: "user",
    split: split.map(([variant, weight]) => ({ variant, weight })),
    type: "rollout",
  }) satisfies Serve;

export const checkout = {
  clientSide: true,
  fallthrough: rollout(["on", 10_000], ["off", 90_000]),
  offVariant: "off",
  on: true,
  rules: [],
  salt: "checkout",
  targets: [],
  variants: [
    { id: "on", value: true },
    { id: "off", value: false },
  ],
} satisfies Flag;

export const rulesetWith = (flag: Partial<Flag>) => ({
  flags: { checkout: { ...checkout, ...flag } },
  segments: { staff: { excluded: [], included: [], rules: [] } },
  version: 1,
});

export const issuesOf = (ruleset: typeof RulesetSchema.Encoded) =>
  decodeRuleset(ruleset).pipe(
    Effect.flip,
    Effect.map(({ message }) => message.split("\n").map((line) => line.trim()))
  );
