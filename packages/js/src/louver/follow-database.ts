import type { ChangeRecord } from "@louver/core/change/step";
import { isSame } from "@louver/core/is-same";
import { millisecondsIn } from "@louver/core/retry/milliseconds-in";
import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved } from "@louver/core/saved";
import {
  DamagedFlagsError,
  readSaved,
} from "@louver/core/saved/damaged-flags-error";
import { keepNewest } from "@louver/core/saved/newest-flags";

import { markOwn, ownError } from "./own-error.ts";
import { within } from "./within.ts";

const firstWait = 5000;
const waitAfterPause = 1000;
const longPause = 60_000;
const longestLoad = 30_000;
const timeToReport = 1000;
const shortestPause = 1000;

/**
 * The functions that an app writes for its own database.
 *
 * @typeParam Loaded - What the database returns. Louver checks it.
 */
export interface FlagDatabase<Loaded = unknown> {
  /** Returns the saved flags as an object that came from JSON, or `undefined` or `null` if there are none yet. Read the main database and not a copy of it. A copy can be behind. Then a change can end without an effect, and `handler` can reject an SDK key that was just created. A client that gets this answer does not try again. All users share the answer, so do not use the transaction of one of them in it. Do not read a flag in it, because that would wait for this load. */
  readonly load: () => Promise<Loaded>;
  /** Stores `next`, but only if the stored version is `next.version - 1`, or if there are no flags yet and `next.version` is 1. Returns whether it stored them. On `false`, Louver loads the flags again and repeats the change. Check and store in one step, for example with `UPDATE … WHERE version = …`, so that no change of another process gets lost, and return for example `result.rowCount === 1`. If it always returns `true`, changes get lost without an error. Do not change a flag in it, because that would wait for this change. `change` says who changed what, for a history in your app. Stop all changes while you restore the database from a backup. Changes that run at that moment can get lost. */
  readonly save: (next: SavedFlags, change: ChangeRecord) => Promise<boolean>;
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

const timeSince = (time: number) => Math.abs(Date.now() - time);

const notJson = (cause: ErrorOptions["cause"]) =>
  ownError("`load` returned something that is not JSON", { cause });

const readFlags = (text: string) => {
  try {
    return readSaved(text);
  } catch (error) {
    throw error instanceof DamagedFlagsError ? markOwn(error) : notJson(error);
  }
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
      void onError(ownError("`waitUntil` failed", { cause: error }));
    }
  };

/**
 * Keeps the newest flags from the database of an app.
 *
 * @returns `ready` loads the flags if they are old. It returns an `arrival` to wait for only if there are none yet, or if nobody asked for a long time. `refresh` loads them in any case, even if another load has just started, and tells if it has the newest flags now. `keepFresh` does this for the connections: it starts a load if the flags are old, at most one per second, and returns the milliseconds until the next one. `loadSaved` only returns them. The rest is from `keepNewest`.
 *
 * Requests share a load. On Cloudflare Workers, it ends with the request that started it, and the promise rejects for the others. The first one that notices this starts the load again, and the others wait for that one. A request that does not wait looks for this only a second after the load started. Otherwise each short request would start a load that the platform stops again.
 */
export const followDatabase = <Loaded>({
  database,
  onError,
  refreshSeconds,
  waitUntil,
}: {
  readonly database: Pick<FlagDatabase<Loaded>, "load">;
  readonly onError: (error: Error) => Promise<void>;
  readonly refreshSeconds: number;
  readonly waitUntil: ((work: Promise<void>) => void) | undefined;
}) => {
  const refreshAfter = millisecondsIn(refreshSeconds);
  const pauseOfConnections = Math.max(refreshAfter, shortestPause);
  const keepAlive = keepAliveWith({ onError, waitUntil });
  const newest = keepNewest(() => Date.now());
  let checkedAt = Number.NEGATIVE_INFINITY;
  let loading = noLoading;

  const loadSaved = async () => {
    const loaded = await within(longestLoad, database.load(), () => {
      throw ownError("`load` did not answer for 30 seconds");
    });

    if (loaded === undefined || loaded === null) {
      return nothingSaved;
    }

    if (isSame<unknown>(loaded, newest.saved())) {
      return newest.saved();
    }

    let text: string;

    try {
      text = JSON.stringify(loaded);
    } catch (error) {
      throw notJson(error);
    }

    return readFlags(text);
  };

  const loadNewest = async (
    attempt: Readonly<Loading>,
    finish = newest.startLoad()
  ): Promise<boolean> => {
    const loaded = await loadSaved();

    if (loading !== attempt) {
      return false;
    }

    const answer = finish(loaded);

    return answer === "again"
      ? await loadNewest(attempt, finish)
      : answer === "newest";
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
              : ownError("`load` failed", { cause: error })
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
    ready: () => {
      const age = timeSince(checkedAt);

      if (age < refreshAfter) {
        return {};
      }

      const isLate = isLoading() && loading.isLate;
      const canAnswer = isLate || age < refreshAfter + longPause;

      if (canAnswer && timeSince(loading.startedAt) < shortestPause) {
        return {};
      }

      const attempt = current();
      const loaded = waitFor(attempt);

      if (canAnswer) {
        return {};
      }

      const isFirst = checkedAt === Number.NEGATIVE_INFINITY;

      return {
        arrival: within(isFirst ? firstWait : waitAfterPause, loaded, () => {
          attempt.isLate = true;

          return false;
        }),
      };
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
