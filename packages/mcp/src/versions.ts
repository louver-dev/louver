import { RevisionConflict } from "@louver/contracts/flag/config";
import type { ProjectFlagSchema } from "@louver/contracts/flag/flag";
import * as Effect from "effect/Effect";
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
