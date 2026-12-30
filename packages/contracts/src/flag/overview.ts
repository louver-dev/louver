import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { EnvironmentIdSchema } from "#contracts/id.ts";
import { FlagConfigSchema } from "#contracts/ruleset/flag.ts";

import { FlagRevisionSchema } from "./config.ts";
import { ProjectFlagSchema } from "./flag.ts";

const EnvironmentOverviewSchema = Schema.Struct({
  environmentId: EnvironmentIdSchema,
  revision: Schema.Natural,
  ...Struct.pick(FlagConfigSchema.fields, ["on", "offVariant", "fallthrough"]),
  rules: Schema.Natural,
  targets: Schema.Natural,
  lastChange: Schema.optionalKey(
    Schema.Struct(
      Struct.pick(FlagRevisionSchema.fields, ["actorId", "createdAt"])
    )
  ),
});

/** A flag with what each environment of its project serves. `rules` and `targets` count the entries of the configuration, without targets that have no keys. If nobody has configured the flag in an environment, `revision` is 0 and `lastChange` is missing. */
export const FlagOverviewSchema = Schema.Struct({
  ...ProjectFlagSchema.fields,
  environments: Schema.Array(EnvironmentOverviewSchema),
});
