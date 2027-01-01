import { inside } from "#core/check/check.ts";
import { own } from "#core/own.ts";
import type { SavedSegment } from "#core/saved/flags.ts";
import { maxNameLength } from "#core/saved/limits.ts";

import { assertWhole } from "./assert-whole.ts";
import type { Step } from "./step.ts";
import { without } from "./without.ts";

const newSegment = (key: string) =>
  ({
    description: "",
    excluded: [],
    included: [],
    name: key.slice(0, maxNameLength),
    rules: [],
  }) satisfies SavedSegment;

/**
 * Changes a segment, and creates it if it does not exist. A new segment has no users.
 *
 * @param key - The key of the segment.
 * @param edit - Returns the changed segment. It gets a copy.
 * @returns The step.
 */
export const changeSegment = (
  key: string,
  edit: (segment: SavedSegment) => SavedSegment
) =>
  ({
    needs: "editor",
    next: (saved) => {
      const before = own(saved.segments, key) ?? newSegment(key);

      const edited = edit(structuredClone(before));

      assertWhole(edited, inside("segments", key));

      return { ...saved, segments: { ...saved.segments, [key]: edited } };
    },
  }) satisfies Step;

/** Deletes a segment. The change does not fit while a flag uses the segment. */
export const deleteSegment = (key: string) =>
  ({
    needs: "editor",
    next: (saved) => ({ ...saved, segments: without(saved.segments, key) }),
  }) satisfies Step;
