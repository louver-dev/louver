import type { Change } from "@louver/core/change/step";
import { isSame } from "@louver/core/is-same";
import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved } from "@louver/core/saved";
import { readSaved } from "@louver/core/saved/damaged-flags-error";

import { keepNewest, timeSince } from "./newest-flags.ts";
import { within } from "./within.ts";

const firstWait = 5000;
const waitAfterPause = 1000;
const longPause = 60_000;
const longestLoad = 30_000;
const timeToReport = 1000;
const second = 1000;
const shortestPause = 1000;

/**
 * The functions that an app writes for its own database.
 *
 * @typeParam Loaded - What the database returns. Louver checks it.
 */
export interface Database<Loaded = unknown> {
  /** Returns the saved flags as an object that came from JSON, or `undefined` or `null` if there are none yet. Read the main database and not a copy of it. A copy can be behind. Then a change can end without an effect, and `handler` can reject an SDK key that was just created. A client that gets this answer does not try again. Do not read a flag in it, because that would wait for this load. */
  readonly load: () => Promise<Loaded>;
  /** Stores `next`, but only if the stored version is `next.version - 1`, or if there are no flags yet and `next.version` is 1. Returns whether it stored them. On `false`, Louver loads the flags again and repeats the change. Check and store in one step, for example with `UPDATE … WHERE version = …`, so that no change of another process gets lost, and return for example `result.rowCount === 1`. If it always returns `true`, changes get lost without an error. Do not change a flag in it, because that would wait for this change. `change` says who changed what, for a history in your app. Stop all changes while you restore the database from a backup. Changes that run at that moment can get lost. */
  readonly save: (next: SavedFlags, change: Change) => Promise<boolean>;
}

interface Loading {
  done: Promise<void>;
  startedAt: number;
  isLate: boolean;
  hasWorked: boolean;
}

const noLoading: Loading = {
  done: Promise.resolve(),
  hasWorked: false,
  isLate: false,
  startedAt: Number.NEGATIVE_INFINITY,
};

const millisecondsIn = (seconds: number) => {
  if (seconds >= 0) {
    return seconds * second;
  }

  throw new RangeError("`refreshSeconds` has to be a number of 0 or more");
};

const keepAliveWith =
  ({
    onError,
    waitUntil,
  }: {
    readonly onError: (error: Error) => Promise<void>;
    readonly waitUntil: ((work: Promise<void>) => void) | undefined;
  }) =>
  (work: Promise<void>) => {
    try {
      waitUntil?.(work);
    } catch (error) {
      void onError(new Error("`waitUntil` failed", { cause: error }));
    }
  };

/**
 * Keeps the newest flags from the database of an app.
 *
 * @returns `ready` loads the flags if they are old. It waits for them only if there are none yet, or if nobody asked for a long time. `refresh` loads them in any case, even if another load has just started, and tells if it has the newest flags now. `keepFresh` does this for the connections: it starts a load if the flags are old, at most one per second, and returns the milliseconds until the next one. `loadSaved` only returns them. The rest is from `keepNewest`.
 *
 * If this process changes the flags during a load, the flags after the change count and not older ones from the load. If the load has a higher version, either another process changed the flags since then, or somebody restored the database and the version is from before that. The load then starts again, but only once. If the same happens again, its flags count until the next load.
 *
 * Requests share a load. On Cloudflare Workers, it ends with the request that started it, and the promise rejects for the others. The first one that notices this starts the load again, and the others wait for that one. A request that does not wait looks for this only a second after the load started. Otherwise each short request would start a load that the platform stops again.
 */
export const followDatabase = <Loaded>({
  database,
  onError,
  refreshSeconds,
  waitUntil,
}: {
  readonly database: Pick<Database<Loaded>, "load">;
  readonly onError: (error: Error) => Promise<void>;
  readonly refreshSeconds: number;
  readonly waitUntil: ((work: Promise<void>) => void) | undefined;
}) => {
  const refreshAfter = millisecondsIn(refreshSeconds);
  const pauseOfConnections = Math.max(refreshAfter, shortestPause);
  const keepAlive = keepAliveWith({ onError, waitUntil });
  const newest = keepNewest();
  let checkedAt = Number.NEGATIVE_INFINITY;
  let loading = noLoading;

  const loadSaved = async () => {
    const loaded = await within(longestLoad, database.load(), () => {
      throw new Error("`load` did not answer for 30 seconds");
    });

    if (loaded === undefined || loaded === null) {
      return nothingSaved;
    }

    return isSame<unknown>(loaded, newest.saved())
      ? newest.saved()
      : readSaved(JSON.stringify(loaded));
  };

  const loadNewest = async (
    attempt: Readonly<Loading>,
    isAgain = false
  ): Promise<boolean> => {
    const before = newest.lastConfirmation();

    const loaded = await loadSaved();

    const confirmation = newest.lastConfirmation();

    if (loading !== attempt) {
      return false;
    }

    if (confirmation === before) {
      return newest.remember(loaded);
    }

    if (loaded.version <= confirmation.flags.version) {
      return newest.remember(confirmation.flags);
    }

    if (!isAgain) {
      return await loadNewest(attempt, true);
    }

    newest.remember(loaded);

    newest.acceptNext();

    return false;
  };

  const run = async (attempt: Readonly<Loading>) => {
    const isCurrent = () => loading === attempt;

    try {
      const hasWorked = await loadNewest(attempt);

      if (isCurrent()) {
        loading.hasWorked = hasWorked;
      }
    } catch (error) {
      if (isCurrent()) {
        keepAlive(
          onError(
            error instanceof Error
              ? error
              : new Error("`load` failed", { cause: error })
          )
        );
      }
    } finally {
      if (isCurrent()) {
        checkedAt = Date.now();

        loading = noLoading;
      }
    }
  };

  const start = () => {
    loading.isLate = false;

    loading.startedAt = Date.now();

    loading.done = run(loading);

    keepAlive(loading.done);
  };

  const isLoading = () =>
    timeSince(loading.startedAt) < longestLoad + timeToReport;

  const current = () => {
    if (!isLoading()) {
      loading = { ...noLoading };

      start();
    }

    return loading;
  };

  const waitFor = async (attempt: Readonly<Loading>): Promise<boolean> => {
    const { done } = attempt;

    try {
      await done;
    } catch {
      if (attempt === loading && attempt.done === done) {
        start();
      }

      if (attempt.done !== done) {
        await waitFor(attempt);
      }
    }

    return attempt.done !== done;
  };

  return {
    ...newest,
    keepFresh: () => {
      const rest = pauseOfConnections - timeSince(checkedAt);

      if (rest > 0) {
        return rest;
      }

      void waitFor(current());

      return pauseOfConnections;
    },
    loadSaved,
    ready: async () => {
      const age = timeSince(checkedAt);

      if (age < refreshAfter) {
        return;
      }

      const isLate = isLoading() && loading.isLate;
      const canAnswer = isLate || age < refreshAfter + longPause;

      if (canAnswer && timeSince(loading.startedAt) < shortestPause) {
        return;
      }

      const attempt = current();
      const loaded = waitFor(attempt);

      if (canAnswer) {
        return;
      }

      const isFirst = checkedAt === Number.NEGATIVE_INFINITY;

      await within(isFirst ? firstWait : waitAfterPause, loaded, () => {
        attempt.isLate = true;

        return false;
      });
    },

    refresh: async () => {
      const running = loading;

      const isFresh = isLoading() && (await waitFor(running));

      if (isFresh) {
        return running.hasWorked;
      }

      const attempt = current();

      await waitFor(attempt);

      return attempt.hasWorked;
    },
  };
};
