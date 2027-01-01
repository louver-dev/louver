import { isSame } from "#core/is-same.ts";
import { reuseUnchanged } from "#core/ruleset/update.ts";

import type { SavedFlags } from "./flags.ts";
import { nothingSaved, rulesetOf } from "./flags.ts";

const longestLag = 30_000;

/**
 * Keeps the newest flags that Louver saw.
 *
 * If this process changes the flags during a load, the flags after the change count and not older ones from the load. If the load has a higher version, either another process changed the flags since then, or somebody restored the database and the version is from before that. The load then has to run again, but only once. If the same happens again, its flags count until the next load.
 *
 * @param now - Returns the time in milliseconds.
 * @returns `isBehind` tells if flags are older than the ones from the last 30 seconds. `confirm` keeps flags that a change just stored or found in the database. If there is already a higher version, nobody knows if that is newer or from before a restore, so the flags of the next load count in any case. It returns false then, and a new load finds out. `startLoad` returns a function that takes the loaded flags. Call it before the load starts. The function says if Louver has the `newest` flags now, if that is `uncertain`, or if the load has to run `again`. Then call the same function with the flags of the second load. If you start another load before this one ends, ignore the flags of this one. `listen` calls a function after each change, and returns a function that ends this.
 */
export const keepNewest = (now: () => number) => {
  let saved = nothingSaved;
  let ruleset = rulesetOf(saved);
  let changedAt = Number.NEGATIVE_INFINITY;
  let confirmation = { flags: nothingSaved };
  const listeners = new Set<() => void>();

  const isBehind = (next: SavedFlags) =>
    next.version < saved.version && Math.abs(now() - changedAt) <= longestLag;

  const remember = (next: SavedFlags, isCertain = false) => {
    if (isSame(next, saved)) {
      return true;
    }

    if (!isCertain && isBehind(next)) {
      return false;
    }

    saved = next;

    ruleset = reuseUnchanged(ruleset, rulesetOf(next));

    changedAt = now();

    for (const listener of listeners) {
      listener();
    }

    return true;
  };

  const acceptNext = () => {
    changedAt = Number.NEGATIVE_INFINITY;
  };

  const keep = (next: SavedFlags) => (remember(next) ? "newest" : "uncertain");

  return {
    isBehind,
    confirm: (next: SavedFlags, isCertain = false) => {
      confirmation = { flags: next };

      const isNewest = remember(next, isCertain);

      if (!isNewest) {
        acceptNext();
      }

      return isNewest;
    },
    listen: (listener: () => void) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    ruleset: () => ruleset,
    saved: () => saved,
    startLoad: () => {
      let before = confirmation;
      let isAgain = false;

      return (loaded: SavedFlags) => {
        if (confirmation === before) {
          return keep(loaded);
        }

        if (loaded.version <= confirmation.flags.version) {
          return keep(confirmation.flags);
        }

        if (!isAgain) {
          before = confirmation;

          isAgain = true;

          return "again";
        }

        remember(loaded);

        acceptNext();

        return "uncertain";
      };
    },
  };
};
