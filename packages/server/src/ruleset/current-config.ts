import type { DefaultVariantsSchema } from "@louver/contracts/flag/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Tables } from "@louver/db/database";
import { and, eq } from "drizzle-orm";

/** Joins a row of `flagConfigs` with the one revision that it serves. */
export const isCurrentRevision = ({
  flagConfigs,
  flagRevisions,
}: Pick<Tables, "flagConfigs" | "flagRevisions">) =>
  and(
    eq(flagRevisions.flagId, flagConfigs.flagId),
    eq(flagRevisions.environmentId, flagConfigs.environmentId),
    eq(flagRevisions.revision, flagConfigs.revision)
  );

/** The config of a flag that nobody has configured in an environment. */
export const unconfigured = ({ off, on }: typeof DefaultVariantsSchema.Type) =>
  ({
    on: false,
    offVariant: off,
    targets: [],
    rules: [],
    fallthrough: { type: "variant", variant: on },
  }) satisfies FlagConfig;
