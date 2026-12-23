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

/**
 * Identifies the state of a flag.
 *
 * @returns A number that is different after each change of the flag.
 */
export const versionOfFlag = ({
  id,
  revision,
}: Pick<typeof ProjectFlagSchema.Type, "id" | "revision">) =>
  Hash.hash({ id, revision });

/**
 * Identifies the state of a configuration.
 *
 * @returns A number that is different after each change of the configuration.
 */
export const versionOfConfig = (
  { environmentId, flagId }: typeof FlagConfigRefSchema.Type,
  { config, revision }: typeof CurrentConfigSchema.Type
) => Hash.hash({ config, environmentId, flagId, revision });

/**
 * Stops a change if somebody else changed the data after the assistant read it.
 *
 * @param expected - The version that the assistant read.
 * @returns An effect that fails with a `RevisionConflict` if the versions are different.
 */
export const requireVersion = (
  expected: number,
  { revision, version }: { readonly revision: number; readonly version: number }
) =>
  expected === version
    ? Effect.void
    : new RevisionConflict({ currentRevision: revision });
