import { isSame } from "#core/is-same.ts";
import { own } from "#core/own.ts";

import type { Ruleset } from "./ruleset.ts";

/** The next version of a ruleset. With `removed`, `flags` and `segments` have only what is new or changed since the version before. Without it, they have everything. */
export interface RulesetUpdate extends Ruleset {
  readonly removed?: {
    readonly flags: readonly string[];
    readonly segments: readonly string[];
  };
}

const changesBetween = <Value>(
  before: Readonly<Record<string, Value>>,
  after: Readonly<Record<string, Value>>
) => ({
  changed: Object.fromEntries(
    Object.entries(after).filter(([key, value]) => before[key] !== value)
  ),
  removed: Object.keys(before).filter((key) => !Object.hasOwn(after, key)),
});

/** Finds what a reader of `before` needs to get to `after`. A flag or a segment that is the same object in both did not change. If more is gone than stays the same, you get `after` itself, because it is shorter than the changes with a list of what is gone. */
export const updateBetween: (
  before: Ruleset,
  after: Ruleset
) => RulesetUpdate = (before, after) => {
  const flags = changesBetween(before.flags, after.flags);
  const segments = changesBetween(before.segments, after.segments);
  const gone = flags.removed.length + segments.removed.length;

  const same = [
    ...Object.entries(after.flags).filter(
      ([key]) => !Object.hasOwn(flags.changed, key)
    ),
    ...Object.entries(after.segments).filter(
      ([key]) => !Object.hasOwn(segments.changed, key)
    ),
  ].length;

  return gone > same
    ? after
    : {
        flags: flags.changed,
        removed: { flags: flags.removed, segments: segments.removed },
        segments: segments.changed,
        version: after.version,
      };
};

const merge = <Value>(
  before: Readonly<Record<string, Value>>,
  changed: Readonly<Record<string, Value>>,
  removed: readonly string[]
) => {
  if (removed.length === 0) {
    return { ...before, ...changed };
  }

  const gone = new Set(removed);

  return {
    ...Object.fromEntries(
      Object.entries(before).filter(([key]) => !gone.has(key))
    ),
    ...changed,
  };
};

/** Applies an update to the version that it was made for. What did not change stays the same object. */
export const applyUpdate: (
  before: Ruleset,
  update: RulesetUpdate
) => Ruleset = (before, { flags, removed, segments, version }) =>
  removed === undefined
    ? { flags, segments, version }
    : {
        flags: merge(before.flags, flags, removed.flags),
        segments: merge(before.segments, segments, removed.segments),
        version,
      };

const reuse = <Value>(
  before: Readonly<Record<string, Value>>,
  after: Readonly<Record<string, Value>>
) =>
  Object.fromEntries(
    Object.entries(after).map(([key, value]) => {
      const old = own(before, key);

      return [key, old !== undefined && isSame(old, value) ? old : value];
    })
  );

/** Takes each flag and segment that did not change from `before`, so that `updateBetween` finds only the others. */
export const reuseUnchanged = (before: Ruleset, after: Ruleset) => ({
  flags: reuse(before.flags, after.flags),
  segments: reuse(before.segments, after.segments),
  version: after.version,
});
