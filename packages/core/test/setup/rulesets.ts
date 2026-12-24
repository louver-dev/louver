import type { Flag } from "@louver/core/ruleset/flag";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { Serve } from "@louver/core/ruleset/serve";

export const serve = (variant: string) =>
  ({ type: "variant", variant }) satisfies Serve;

export const flagWith = (flag: Partial<Flag>) =>
  ({
    clientSide: false,
    fallthrough: serve("rest"),
    offVariant: "off",
    on: true,
    rules: [],
    salt: "checkout",
    targets: [],
    variants: ["rest", "off", "first", "second"].map((id) => ({
      id,
      value: `value of ${id}`,
    })),
    ...flag,
  }) satisfies Flag;

export const rulesetWith = (
  flag: Partial<Flag>,
  segments: Ruleset["segments"] = {}
) =>
  ({
    segments,
    flags: { checkout: flagWith(flag) },
    version: 1,
  }) satisfies Ruleset;
