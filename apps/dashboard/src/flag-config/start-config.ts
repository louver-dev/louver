import type { DefaultVariantsSchema } from "@louver/contracts/flag/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";

/** What a flag serves in an environment until somebody configures it there: it is off. */
export const startConfig = ({ off, on }: typeof DefaultVariantsSchema.Type) =>
  ({
    fallthrough: { type: "variant", variant: on },
    offVariant: off,
    on: false,
    rules: [],
    targets: [],
  }) satisfies FlagConfig;
