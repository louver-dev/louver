import { mapValues } from "#core/map-values.ts";

import type { SavedFlags, SavedSdkKey } from "./flags.ts";

/** The saved flags, without the hashes of the SDK keys. */
export interface VisibleFlags extends Omit<SavedFlags, "sdkKeys"> {
  readonly sdkKeys: Readonly<Record<string, Omit<SavedSdkKey, "hash">>>;
}

const withoutHash = ({
  createdAt,
  kind,
  lastCharacters,
  name,
}: SavedSdkKey) => ({ createdAt, kind, lastCharacters, name });

/**
 * Prepares the saved flags for a page that shows them.
 *
 * @param saved - The saved flags.
 * @returns A copy without the hashes of the SDK keys.
 */
export const visibleFlags = (saved: SavedFlags) => {
  const { sdkKeys, ...rest } = structuredClone(saved);

  return {
    ...rest,
    sdkKeys: mapValues(sdkKeys, withoutHash),
  } satisfies VisibleFlags;
};
