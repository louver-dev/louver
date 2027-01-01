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

const olderFlags =
  "`load` returned older flags than before, and they already look like after this change. It reads a copy of the database that is behind, or somebody restored an older state. Louver saved nothing";

interface Call {
  readonly place: number;
  readonly time: number;
  readonly waitForEnd: () => Promise<void>;
}

interface Attempt {
  readonly saved: SavedFlags;
  readonly highest: number;
  readonly round: number;
  readonly triesAlone: number;
}

/**
 * Changes the flags in the database of an app. The changes run in the order of the calls, as long as each needs less than 30 seconds. Cloudflare Workers can stop a change that still waits. It then looks ready, although the changes before it are not, so a change waits for each one before it.
 *
 * @returns Makes a change, or the one that a function returns when it is its turn, and repeats it on newer flags while other processes are faster. It returns the flags after the change.
 */
export const changeDatabase = <Loaded>({
  database,
  followed: { confirm, isBehind, loadSaved },
}: {
  readonly database: Pick<Database<Loaded>, "save">;
  readonly followed: Pick<
    ReturnType<typeof followDatabase>,
    "confirm" | "isBehind" | "loadSaved"
  >;
}) => {
  let calls: readonly Call[] = [];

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
      if (wasBehind) {
        return {};
      }

      confirm(saved);

      return { after: saved };
    }

    const { change, next } = result;

    const isDone = await isStored(next, change);

    if (isDone) {
      confirm(next, wasBehind);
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

  let lastPlace = 0;
  let lastTurnAt = Number.NEGATIVE_INFINITY;

  const callsBefore = ({ place }: Call) =>
    calls.filter((other) => other.place < place);

  const waitForEarlier = async (call: Call): Promise<boolean> => {
    const before = callsBefore(call).at(-1);

    if (before === undefined) {
      return true;
    }

    await before.waitForEnd();

    calls = calls.filter((other) => other !== before);

    return await waitForEarlier(call);
  };

  const waitForTurn = async (call: Call, earlier = waitForEarlier(call)) => {
    const waitingAhead = callsBefore(call).length;
    const start = Math.max(call.time, lastTurnAt);
    const end = start + longestTurn + waitingAhead * headStart;
    const rest = end - performance.now();

    const isMyTurn = rest <= 0 || (await within(rest, earlier, () => false));

    if (!isMyTurn) {
      await waitForTurn(call, earlier);

      return;
    }

    lastTurnAt = performance.now();

    calls = calls.filter(({ place }) => place >= call.place);
  };

  return async (step: Step | (() => Promise<Step>), person: Person) => {
    lastPlace += 1;

    const call = {
      place: lastPlace,
      time: performance.now(),
      waitForEnd: async () => {
        await Promise.allSettled([changed]);
      },
    };

    calls = [...calls, call];

    const makeChange = async () => {
      await waitForTurn(call);

      const ready = "next" in step ? step : await step();

      const saved = await loadSaved();

      return await run(ready, person, {
        saved,
        highest: saved.version,
        round: 0,
        triesAlone: 0,
      });
    };

    const changed = makeChange();

    return await changed;
  };
};
