import { apply } from "#core/change/apply.ts";
import { InvalidChangeError } from "#core/change/invalid-change-error.ts";
import type { GivenPerson, Step } from "#core/change/step.ts";
import { isSame } from "#core/is-same.ts";
import type { SavedFlags } from "#core/saved/flags.ts";
import type { keepNewest } from "#core/saved/newest-flags.ts";

import { NeverSavedError } from "./never-saved-error.ts";

const mostTries = 6;
const mostRounds = 50;
const firstPause = 25;
const longestPause = 400;
const growth = 2;
const shortestPart = 0.5;

const olderFlags =
  "`load` returned older flags than before, and they already look like after this change. It reads a copy of the database that is behind, or somebody restored an older state. Louver saved nothing";

/**
 * Repeats a change on newer flags while other processes are faster. Nothing here waits. The caller loads, saves and waits.
 *
 * @param newest - The newest flags of this process, from `keepNewest`.
 * @param change - The change, who makes it, and the flags from the database.
 * @returns `next` takes the time and says what to do:
 *
 * - `save`: store `next`, which is a copy. If the database did, call `confirm` right after it. It returns the flags after the change. If `isNewest` is false, load the flags once more before you go on, because nobody knows yet if other flags that arrived in the meantime are newer. If the database did not, go on like with `wait`.
 * - `stop`: the flags in `after` are already as they should be.
 * - `wait`: nobody knows that yet, because the flags are behind.
 *
 * To go on, wait for `pause`, load the flags, pass them to `retry`, and call `next` again. `pause` takes a random number from 0 to 1, and returns milliseconds. `next` and `retry` throw an error when more attempts make no sense.
 */
export const attemptsOf = (
  {
    confirm,
    isBehind,
    saved: newestSaved,
  }: Pick<ReturnType<typeof keepNewest>, "confirm" | "isBehind" | "saved">,
  {
    person,
    step,
    ...first
  }: {
    readonly person: GivenPerson;
    readonly saved: SavedFlags;
    readonly step: Step;
  }
) => {
  let { saved } = first;
  let highest = saved.version;
  let round = 0;
  let triesAlone = 0;
  let sent: SavedFlags | undefined;
  let refusal: InvalidChangeError | undefined;

  const applyStep = (at: Date) => {
    try {
      return { result: apply(saved, step, { at, person }) };
    } catch (error) {
      if (error instanceof InvalidChangeError && isBehind(saved)) {
        return { error };
      }

      throw error;
    }
  };

  return {
    next: (at: Date) => {
      const { error, result } = applyStep(at);

      refusal = error;

      sent = result?.next;

      if (error !== undefined) {
        return { todo: "wait" } as const;
      }

      const wasBehind = isBehind(saved);

      if (result !== undefined) {
        const { change, next } = result;
        const before = newestSaved();

        return {
          change,
          confirm: () => {
            const isCertain = wasBehind && newestSaved() === before;

            return { after: next, isNewest: confirm(next, isCertain) };
          },
          next: structuredClone(next),
          todo: "save",
        } as const;
      }

      if (wasBehind) {
        return { todo: "wait" } as const;
      }

      confirm(saved);

      return { after: saved, todo: "stop" } as const;
    },
    pause: (random: number) =>
      Math.min(firstPause * growth ** round, longestPause) *
      (shortestPart + random),
    retry: (newer: SavedFlags) => {
      const isFromOthers =
        newer.version > highest && !isSame<unknown>(newer, sent);

      triesAlone = isFromOthers ? 0 : triesAlone + 1;

      round += 1;

      if (triesAlone === mostTries || round === mostRounds) {
        throw (
          refusal ??
          (sent === undefined ? new Error(olderFlags) : new NeverSavedError())
        );
      }

      highest = Math.max(highest, newer.version);

      saved = newer;
    },
  };
};
