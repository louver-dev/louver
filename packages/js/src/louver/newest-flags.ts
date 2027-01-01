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
 * @returns `isBehind` tells if flags are older than the ones from the last 30 seconds. `remember` keeps flags that are not behind, or that are certain, and tells if it has them now. `listen` calls a function after each change, and returns a function that ends this.
 */
export const keepNewest = () => {
  let saved = nothingSaved;
  let ruleset = rulesetOf(saved);
  let changedAt = Number.NEGATIVE_INFINITY;
  const listeners = new Set<() => void>();

  const isBehind = (next: SavedFlags) =>
    next.version < saved.version && timeSince(changedAt) <= longestLag;

  return {
    isBehind,
    listen: (listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    remember: (next: SavedFlags, isCertain = false) => {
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
    },
    ruleset: () => ruleset,
    saved: () => saved,
  };
};
