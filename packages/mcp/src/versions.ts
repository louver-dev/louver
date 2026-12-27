import type {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { RevisionConflict } from "@louver/contracts/flag/config";
import type { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import type {
  CurrentSegmentConfigSchema,
  SegmentConfigRefSchema,
} from "@louver/contracts/segment/config";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";
import * as Schema from "effect/Schema";

/** Identifies what an assistant read. A new flag or environment with the same key has another version. */
export const Version = Schema.String;

/**
 * Identifies the state of a flag.
 *
 * @returns The id of the flag and its revision.
 */
export const versionOfFlag = ({
  id,
  revision,
}: Pick<typeof ProjectFlagSchema.Type, "id" | "revision">) =>
  `${id}.${revision}`;

/**
 * Identifies the state of a configuration.
 *
 * @returns The place of the configuration, its revision, and a hash of its content.
 */
export const versionOfConfig = (
  { environmentId, flagId }: typeof FlagConfigRefSchema.Type,
  { config, revision }: typeof CurrentConfigSchema.Type
) => `${flagId}.${environmentId}.${revision}.${Hash.hash(config)}`;

/**
 * Identifies who is in a segment.
 *
 * @returns The place of the configuration, its revision, and a hash of its content.
 */
export const versionOfSegment = (
  { environmentId, segmentId }: typeof SegmentConfigRefSchema.Type,
  { config, revision }: typeof CurrentSegmentConfigSchema.Type
) => `${segmentId}.${environmentId}.${revision}.${Hash.hash(config)}`;

/**
 * Stops a change if somebody else changed the data after the assistant read it.
 *
 * @param expected - The version that the assistant read.
 * @returns An effect that fails with a `RevisionConflict` if the versions are different.
 */
export const requireVersion = (
  expected: string,
  { revision, version }: { readonly revision: number; readonly version: string }
) =>
  expected === version
    ? Effect.void
    : new RevisionConflict({ currentRevision: revision });
