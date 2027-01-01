import { apply } from "@louver/core/change/apply";
import { InvalidChangeError } from "@louver/core/change/invalid-change-error";
import type { Change, Person, Step } from "@louver/core/change/step";
import { isSame } from "@louver/core/is-same";
import type { SavedFlags } from "@louver/core/saved";

import type { Database, followDatabase } from "./follow-database.ts";
import { NeverSavedError } from "./never-saved-error.ts";
import { within } from "./within.ts";

const longestSave = 30_000;
const longestTurn = 30_000;
const headStart = 100;
const mostTries = 6;
const mostRounds = 50;
const firstPause = 25;
const longestPause = 400;
const growth = 2;
const shortestPart = 0.5;

const pause = async (round: number) => {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  const part = shortestPart + Math.random();

  setTimeout(
    resolve,
    Math.min(firstPause * growth ** round, longestPause) * part
  );

  await promise;
};

const hasEnded = async (change: Promise<unknown>) => {
  await Promise.allSettled([change]);

  return true;
};

const olderFlags =
  "`load` returned older flags than before, and they already look like after this change. It reads a copy of the database that is behind, or somebody restored an older state. Louver saved nothing";

interface Attempt {
  readonly saved: SavedFlags;
  readonly highest: number;
  readonly round: number;
  readonly triesAlone: number;
}

/**
 * Changes the flags in the database of an app. One change of a process waits for the one before it.
 *
 * @returns Makes a change, or the one that a function returns when it is its turn, and repeats it on newer flags while other processes are faster. It returns the flags after the change.
 */
export const changeDatabase = <Loaded>({
  database,
  followed: { isBehind, loadSaved, remember },
}: {
  readonly database: Pick<Database<Loaded>, "save">;
  readonly followed: Pick<
    ReturnType<typeof followDatabase>,
    "isBehind" | "loadSaved" | "remember"
  >;
}) => {
  let last: Promise<unknown> = Promise.resolve();

  const isStored = async (next: SavedFlags, change: Change) => {
    const answer = await within<unknown>(
      longestSave,
      database.save(structuredClone(next), change),
      () => {
        throw new Error(
          "`save` did not answer for 30 seconds. Nobody knows whether it stored the change"
        );
      }
    );

    if (answer !== true && answer !== false) {
      throw new TypeError(
        "`save` has to return true or false, but it returned something else. The change may be stored already"
      );
    }

    return answer;
  };

  const applyTo = (saved: SavedFlags, step: Step, person: Person) => {
    try {
      return { result: apply(saved, step, { at: new Date(), person }) };
    } catch (error) {
      if (error instanceof InvalidChangeError && isBehind(saved)) {
        return { error };
      }

      throw error;
    }
  };

  const tryOnce = async (step: Step, person: Person, saved: SavedFlags) => {
    const { error, result } = applyTo(saved, step, person);

    if (error !== undefined) {
      return { error };
    }

    const wasBehind = isBehind(saved);

    if (result === undefined) {
      remember(saved);

      return { after: wasBehind ? undefined : saved };
    }

    const { change, next } = result;

    const isDone = await isStored(next, change);

    if (isDone) {
      remember(next, wasBehind);
    }

    return { next, after: isDone ? next : undefined };
  };

  const run = async (
    step: Step,
    person: Person,
    { highest, round, saved, triesAlone }: Attempt
  ): Promise<SavedFlags> => {
    const { after, error, next } = await tryOnce(step, person, saved);

    if (after !== undefined) {
      return after;
    }

    await pause(round);

    const newer = await loadSaved();

    const isFromOthers =
      newer.version > highest && !isSame<unknown>(newer, next);

    const attempt = {
      highest: Math.max(highest, newer.version),
      round: round + 1,
      saved: newer,
      triesAlone: isFromOthers ? 0 : triesAlone + 1,
    };

    if (attempt.triesAlone === mostTries || attempt.round === mostRounds) {
      throw (
        error ??
        (next === undefined ? new Error(olderFlags) : new NeverSavedError())
      );
    }

    return await run(step, person, attempt);
  };

  let calls = 0;
  let lastTurn = { place: 0, time: Number.NEGATIVE_INFINITY };

  const waitForTurn = async (
    earlier: Promise<boolean>,
    call: { readonly place: number; readonly time: number }
  ) => {
    const waitingAhead = call.place - lastTurn.place - 1;
    const start = Math.max(call.time, lastTurn.time);
    const end = start + longestTurn + waitingAhead * headStart;
    const rest = end - performance.now();

    const isMyTurn = rest <= 0 || (await within(rest, earlier, () => false));

    if (isMyTurn) {
      lastTurn = { place: call.place, time: performance.now() };

      return;
    }

    await waitForTurn(earlier, call);
  };

  return async (step: Step | (() => Promise<Step>), person: Person) => {
    const earlier = hasEnded(last);

    calls += 1;

    const call = { place: calls, time: performance.now() };

    const runNext = async () => {
      await waitForTurn(earlier, call);

      const ready = "next" in step ? step : await step();

      const saved = await loadSaved();

      return await run(ready, person, {
        saved,
        highest: saved.version,
        round: 0,
        triesAlone: 0,
      });
    };

    const next = runNext();

    last = next;

    return await next;
  };
};
