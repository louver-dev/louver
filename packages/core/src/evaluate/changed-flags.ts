import { own } from "#core/own.ts";
import type { Flag } from "#core/ruleset/flag.ts";
import type { Ruleset } from "#core/ruleset/ruleset.ts";

const answers = new WeakMap<Ruleset, WeakMap<Ruleset, readonly string[]>>();

const compare = (before: Ruleset, after: Ruleset) => {
  const usesChangedSegment = ({ rules }: Flag) =>
    before.segments !== after.segments &&
    rules.some(({ conditions }) =>
      conditions.some(
        (condition) =>
          condition.type === "segment" &&
          own(before.segments, condition.segment) !==
            own(after.segments, condition.segment)
      )
    );

  const changed = Object.entries(after.flags).flatMap(([key, flag]) =>
    own(before.flags, key) !== flag || usesChangedSegment(flag) ? [key] : []
  );

  const removed = Object.keys(before.flags).filter(
    (key) => own(after.flags, key) === undefined
  );

  return [...changed, ...removed];
};

/** Finds the flags that can have another value than before, for any context. A flag or a segment that is the same object in both rulesets did not change. */
export const changedFlags = (before: Ruleset, after: Ruleset) => {
  const answersFor = answers.get(after) ?? new WeakMap();
  const keys = answersFor.get(before) ?? compare(before, after);

  answersFor.set(before, keys);

  answers.set(after, answersFor);

  return keys;
};
