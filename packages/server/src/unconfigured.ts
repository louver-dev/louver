import type { DefaultVariantsSchema } from "@louver/contracts/project-flag";
import type { FlagConfig } from "@louver/core/flag";

export const unconfigured = ({ off, on }: typeof DefaultVariantsSchema.Type) =>
  ({
    on: false,
    offVariant: off,
    targets: [],
    rules: [],
    fallthrough: { type: "variant", variant: on },
  }) satisfies FlagConfig;
