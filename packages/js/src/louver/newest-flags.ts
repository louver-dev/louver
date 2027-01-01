import { reuseUnchanged } from "@louver/core/ruleset/update";
import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved, rulesetOf } from "@louver/core/saved";

const longestLag = 30_000;

/**
 * Measures how long ago something was, also if somebody set the clock back.
 *
 * @param time - From `Date.now()`.
 * @returns The milliseconds.
 */
export const timeSince = (time: number) => Math.abs(Date.now() - time);

/**
 * Keeps the newest flags that Louver saw.
 *
 * @returns `isBehind` tells if flags are older than the ones from the last 30 seconds. `remember` keeps flags that are not behind, or that are certain, and tells if it has them now. `confirm` does this for flags that a change just stored or found in the database. If it already has a higher version, nobody knows if that is newer or from before a restore, so it then calls `acceptNext`, and the flags of the next load count in any case. `lastConfirmation` has the flags from the last `confirm`, and is another object after each one. `listen` calls a function after each change, and returns a function that ends this.
 */
export const keepNewest = () => {
  let saved = nothingSaved;
  let ruleset = rulesetOf(saved);
  let changedAt = Number.NEGATIVE_INFINITY;
  let confirmation = { flags: nothingSaved };
  const listeners = new Set<() => void>();

  const isBehind = (next: SavedFlags) =>
    next.version < saved.version && timeSince(changedAt) <= longestLag;

  const remember = (next: SavedFlags, isCertain = false) => {
    if (next === saved) {
      return true;
    }

    if (!isCertain && isBehind(next)) {
      return false;
    }

    saved = next;

    ruleset = reuseUnchanged(ruleset, rulesetOf(next));

    changedAt = Date.now();

    for (const listener of listeners) {
      listener();
    }

    return true;
  };

  const acceptNext = () => {
    changedAt = Number.NEGATIVE_INFINITY;
  };

  return {
    acceptNext,
    isBehind,
    remember,
    confirm: (next: SavedFlags, isCertain = false) => {
      confirmation = { flags: next };

      if (!remember(next, isCertain)) {
        acceptNext();
      }
    },
    lastConfirmation: () => confirmation,
    listen: (listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    ruleset: () => ruleset,
    saved: () => saved,
  };
};
