import { isObject } from "#core/check/plain.ts";
import type { SavedFlag, SavedSegment } from "#core/saved/flags.ts";

import { InvalidChangeError } from "./invalid-change-error.ts";

/** Throws an `InvalidChangeError` if the `edit` function of an app returned nothing or a promise. */
export const assertWhole = (edited: SavedFlag | SavedSegment, at: string) => {
  if (isObject(edited)) {
    return;
  }

  void Promise.allSettled([Promise.resolve(edited)]);

  throw new InvalidChangeError([
    {
      at,
      problem:
        "is not a plain object. `edit` has to return everything, and not a promise",
    },
  ]);
};
