import type { Change } from "@louver/core/change/step";
import { isSame } from "@louver/core/is-same";
import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { readSaved } from "@louver/core/saved/damaged-flags-error";

import { within } from "./within.ts";

const firstWait = 5000;
const waitAfterPause = 1000;
const longPause = 60_000;
const longestLoad = 30_000;
const timeToReport = 1000;
const longestLag = 30_000;
const second = 1000;

/**
 * The functions that an app writes for its own database.
 *
 * @typeParam Loaded - What the database returns. Louver checks it.
 */
export interface Database<Loaded = unknown> {
  /** Returns the saved flags as an object that came from JSON, or `undefined` or `null` if there are none yet. Read the main database and not a copy of it. A copy can be behind, and then a change can end without an effect. Do not read a flag in it, because that would wait for this load. */
  readonly load: () => Promise<Loaded>;
  /** Stores `next`, but only if the stored version is `next.version - 1`, or if there are no flags yet and `next.version` is 1. Returns whether it stored them. On `false`, Louver loads the flags again and repeats the change. Check and store in one step, for example with `UPDATE … WHERE version = …`, so that no change of another process gets lost, and return for example `result.rowCount === 1`. If it always returns `true`, changes get lost without an error. Do not change a flag in it, because that would wait for this change. `change` says who changed what, for a history in your app. */
  readonly save: (next: SavedFlags, change: Change) => Promise<boolean>;
}

interface Loading {
  done: Promise<void>;
  readonly startedAt: number;
  isLate: boolean;
}

const noLoading: Loading = {
  done: Promise.resolve(),
  isLate: false,
  startedAt: Number.NEGATIVE_INFINITY,
};

const millisecondsIn = (seconds: number) => {
  if (seconds >= 0) {
    return seconds * second;
  }

  throw new RangeError("`refreshSeconds` has to be a number of 0 or more");
};

const timeSince = (time: number) => Math.abs(Date.now() - time);

/**
 * Keeps the newest flags from the database of an app.
 *
 * @returns `ready` loads the flags if they are old. It waits for them only if there are none yet, or if nobody asked for a long time. `refresh` loads them in any case, even if another load has just started. `loadSaved` only returns them. `isBehind` tells if flags are older than the ones from the last 30 seconds. `remember` keeps flags that are not behind, or that are certain.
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
  let saved = nothingSaved;
  let ruleset = rulesetOf(saved);
  let checkedAt = Number.NEGATIVE_INFINITY;
  let changedAt = Number.NEGATIVE_INFINITY;
  let loading = noLoading;

  const loadSaved = async () => {
    const loaded = await within(longestLoad, database.load(), () => {
      throw new Error("`load` did not answer for 30 seconds");
    });

    if (loaded === undefined || loaded === null) {
      return nothingSaved;
    }

    return isSame<unknown>(loaded, saved)
      ? saved
      : readSaved(JSON.stringify(loaded));
  };

  const isBehind = (next: SavedFlags) =>
    next.version < saved.version && timeSince(changedAt) <= longestLag;

  const remember = (next: SavedFlags, isCertain = false) => {
    if (next !== saved && (isCertain || !isBehind(next))) {
      saved = next;

      ruleset = rulesetOf(next);

      changedAt = Date.now();
    }
  };

  const keepAlive = (work: Promise<void>) => {
    try {
      waitUntil?.(work);
    } catch (error) {
      void onError(new Error("`waitUntil` failed", { cause: error }));
    }
  };

  const run = async (isCurrent: () => boolean) => {
    try {
      const next = await loadSaved();

      if (isCurrent()) {
        remember(next);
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
    const started = { ...noLoading, startedAt: Date.now() };

    loading = started;

    started.done = run(() => loading === started);

    keepAlive(started.done);

    return started;
  };

  const isLoading = () =>
    timeSince(loading.startedAt) < longestLoad + timeToReport;

  const current = () => (isLoading() ? loading : start());

  return {
    isBehind,
    loadSaved,
    remember,
    ready: async () => {
      const age = timeSince(checkedAt);

      if (age < refreshAfter) {
        return;
      }

      const attempt = current();

      if (attempt.isLate || age < refreshAfter + longPause) {
        return;
      }

      const isFirst = checkedAt === Number.NEGATIVE_INFINITY;

      await within(isFirst ? firstWait : waitAfterPause, attempt.done, () => {
        attempt.isLate = true;
      });
    },

    refresh: async () => {
      if (isLoading()) {
        await loading.done;
      }

      await current().done;
    },

    ruleset: () => ruleset,
  };
};
