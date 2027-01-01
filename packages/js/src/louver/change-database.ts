import type { ChangeRecord, GivenPerson, Step } from "@louver/core/change/step";
import { attemptsOf } from "@louver/core/retry/attempts";
import type { SavedFlags } from "@louver/core/saved";

import type { FlagDatabase, followDatabase } from "./follow-database.ts";
import { within } from "./within.ts";

const longestSave = 30_000;
const longestTurn = 30_000;
const headStart = 100;

const pause = async (time: number) => {
  const { promise, resolve } = Promise.withResolvers<undefined>();

  setTimeout(resolve, time);

  await promise;
};

type Attempts = ReturnType<typeof attemptsOf>;

interface Call {
  readonly place: number;
  readonly time: number;
  readonly waitForEnd: () => Promise<void>;
}

/**
 * Changes the flags in the database of an app. The changes run in the order of the calls, as long as each needs less than 30 seconds. Cloudflare Workers can stop a change that still waits. It then looks ready, although the changes before it are not, so a change waits for each one before it.
 *
 * @returns Makes a change, or the one that a function returns when it is its turn, and repeats it on newer flags while other processes are faster. It returns the flags after the change.
 */
export const changeDatabase = <Loaded>({
  database,
  followed,
}: {
  readonly database: Pick<FlagDatabase<Loaded>, "save">;
  readonly followed: Pick<
    ReturnType<typeof followDatabase>,
    "confirm" | "isBehind" | "loadSaved" | "refresh" | "saved"
  >;
}) => {
  let calls: readonly Call[] = [];

  const isStored = async (next: SavedFlags, change: ChangeRecord) => {
    const answer = await within<unknown>(
      longestSave,
      database.save(next, change),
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

  const run = async (attempts: Readonly<Attempts>): Promise<SavedFlags> => {
    const attempt = attempts.next(new Date());

    if (attempt.todo === "stop") {
      return attempt.after;
    }

    if (
      attempt.todo === "save" &&
      (await isStored(attempt.next, attempt.change))
    ) {
      const { after, isNewest } = attempt.confirm();

      if (!isNewest) {
        await followed.refresh();
      }

      return after;
    }

    await pause(attempts.pause(Math.random()));

    attempts.retry(await followed.loadSaved());

    return await run(attempts);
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

  return async (step: Step | (() => Promise<Step>), person: GivenPerson) => {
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

      const saved = await followed.loadSaved();

      return await run(attemptsOf(followed, { person, saved, step: ready }));
    };

    const changed = makeChange();

    return await changed;
  };
};
