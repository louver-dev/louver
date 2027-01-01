import type { Person } from "@louver/core/change/step";
import type { FlagDefinition } from "@louver/core/definition";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";

import { warnAbout } from "#js/store.ts";

import { changeDatabase } from "./change-database.ts";
import type { Editor } from "./editor.ts";
import { editorOf } from "./editor.ts";
import type { Database } from "./follow-database.ts";
import { followDatabase } from "./follow-database.ts";

const defaultRefreshSeconds = 5;

const warn = warnAbout("the database");

const reportTo =
  (onError: (error: Error) => Promise<void> | void) =>
  async (failure: Error) => {
    try {
      await onError(failure);
    } catch (error) {
      warn(new Error("`onError` failed", { cause: error }));
    }
  };

/**
 * The settings of `createLouver`.
 *
 * @typeParam Loaded - What the database returns. Louver checks it.
 */
export interface LouverOptions<Loaded> {
  /** Where your app keeps the flags. */
  readonly database: Database<Loaded>;
  /** After this time, the next `get` loads the flags again in the background. Defaults to 5. */
  readonly refreshSeconds?: number | undefined;
  /** Called when Louver cannot load the flags or keep a load alive: with the error of `load`, or with a `DamagedFlagsError` from `@louver/js/errors`. The flags keep their last values. It can be async. By default, Louver writes a warning to the console. */
  readonly onError?:
    | ((error: Error) => Promise<void>)
    | ((error: Error) => void)
    | undefined;
  /** Keeps a load alive that is not ready when your app answers a request. Only Cloudflare Workers and similar platforms need it, because they stop all work after the answer. Pass `waitUntil` from `cloudflare:workers` there, not `ctx.waitUntil` without its `ctx`. Without it, the flags there are often a minute old, and a request can fail. It is only for loads: wait for each change before you answer. */
  readonly waitUntil?: ((work: Promise<void>) => void) | undefined;
}

/** Reads and changes the flags of one environment. Create it with `createLouver`. */
export interface Louver {
  /** Returns the value of a flag for one user. It never fails: without flags, you get the default value. The first call waits for the flags, for at most 5 seconds. Later calls answer at once. Only after a pause of more than a minute, one waits up to a second for newer flags. All calls share a value that is an object or a list, so do not change it. */
  readonly get: <Value>(
    flag: FlagDefinition<Value>,
    context?: EvaluationContext
  ) => Promise<Value>;
  /** Returns the values of all flags with `clientSide: true` for one user. Pass them to `createClient` or to React as `initial`, so that the first render is correct. */
  readonly forClient: (context?: EvaluationContext) => Promise<ServedFlags>;
  /** Returns the changes that a person of your app can make. Your app checks who it is and which role it has. */
  readonly as: (person: Person) => Editor;
  /** Loads the flags now. Call it when another process says that it changed them, if 5 seconds are too long. If that fails, `onError` gets the error, and the flags keep their last values. */
  readonly refresh: () => Promise<void>;
}

/**
 * Reads and changes flags in the database of your app. Create one for each environment, and keep it as long as the process runs.
 *
 * @returns The functions to read and to change flags.
 */
export const createLouver = <Loaded>({
  database,
  onError = warn,
  refreshSeconds = defaultRefreshSeconds,
  waitUntil,
}: LouverOptions<Loaded>) => {
  const followed = followDatabase({
    database,
    refreshSeconds,
    waitUntil,
    onError: reportTo(onError),
  });

  const { loadSaved, ready, refresh, ruleset } = followed;

  const change = changeDatabase({ database, followed });

  const louver: Louver = {
    as: (person) =>
      editorOf(async (step) => {
        await change(step, person);
      }, loadSaved),
    forClient: async (context = {}) => {
      await ready();

      return evaluateClientSide(ruleset(), context);
    },
    get: async (flag, context = {}) => {
      await ready();

      const evaluation = evaluate(ruleset(), flag.key, context);

      const value =
        evaluation.type === "served" ? flag.parse(evaluation.value) : undefined;

      if (value === undefined) {
        return flag.default;
      }

      return value;
    },
    refresh,
  };

  return louver;
};
