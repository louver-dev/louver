import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag-config";
import { RevisionConflict } from "@louver/contracts/flag-config";
import type { ProjectFlagSchema } from "@louver/contracts/project-flag";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";

/** Identifies what an assistant read. A new flag or environment with the same key has another version. */
export const Version = Schema.Int;

export const versionOfFlag = ({
  id,
  revision,
}: Pick<typeof ProjectFlagSchema.Type, "id" | "revision">) =>
  Hash.hash({ id, revision });

export const versionOfConfig = (
  { environmentId, flagId }: typeof FlagConfigRefSchema.Type,
  { config, revision }: typeof CurrentConfigSchema.Type
) => Hash.hash({ config, environmentId, flagId, revision });

export const requireVersion = (
  expected: number,
  { revision, version }: { readonly revision: number; readonly version: number }
) =>
  expected === version
    ? Effect.void
    : new RevisionConflict({ currentRevision: revision });
