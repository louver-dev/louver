import { own } from "#core/own.ts";
import type { SavedSdkKey } from "#core/saved/flags.ts";

import { InvalidChangeError } from "./invalid-change-error.ts";
import type { Step } from "./step.ts";
import { without } from "./without.ts";

/** Adds an SDK key, with only the hash of its secret. */
export const addSdkKey = (id: string, key: SavedSdkKey) =>
  ({
    needs: "admin",
    next: (saved) => ({ ...saved, sdkKeys: { ...saved.sdkKeys, [id]: key } }),
  }) satisfies Step;

/** Deletes an SDK key. What uses the key gets no flags any more. The change does not fit if there is no such key. If the step runs again after the key is gone, it changes nothing. */
export const deleteSdkKey = (id: string) => {
  let isFound = false;

  return {
    needs: "admin",
    next: (saved) => {
      isFound ||= own(saved.sdkKeys, id) !== undefined;

      if (!isFound) {
        throw new InvalidChangeError([
          {
            at: "sdkKeys",
            problem: "has no SDK key with this id. The ids are in `read`",
          },
        ]);
      }

      return { ...saved, sdkKeys: without(saved.sdkKeys, id) };
    },
  } satisfies Step;
};
