import type { Person } from "@louver/core/change/step";
import type { FlagDefinition } from "@louver/core/definition";
import { evaluate, evaluateClientSide } from "@louver/core/evaluate";
import type { ServedFlags } from "@louver/core/evaluation";
import type { WrittenContext } from "@louver/core/ruleset/context";

import { warnAbout } from "#js/store.ts";

import { changeDatabase } from "./change-database.ts";
import type { AnyContext, ContextFor } from "./context.ts";
import type { Description, Descriptions } from "./description.ts";
import type { Editor } from "./editor.ts";
import { editorOf } from "./editor.ts";
import type { Database } from "./follow-database.ts";
import { followDatabase } from "./follow-database.ts";
import { handlerOf } from "./handler.ts";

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
  /** After this time, the next `get` loads the flags again in the background. While a client of `handler` is connected, Louver loads them each time after this time, for all clients together, but at most once per second. Defaults to 5. */
  readonly refreshSeconds?: number | undefined;
  /** Called when Louver cannot load the flags or keep a load alive: with the error of `load`, or with a `DamagedFlagsError` from `@louver/js/errors`. The flags keep their last values. It can be async. By default, Louver writes a warning to the console. */
  readonly onError?:
    | ((error: Error) => Promise<void>)
    | ((error: Error) => void)
    | undefined;
  /** Keeps a load alive that is not ready when your app answers a request. Only Cloudflare Workers and similar platforms need it, because they stop all work after the answer. Pass `waitUntil` from `cloudflare:workers` there, not `ctx.waitUntil` without its `ctx`. Without it, the flags there are often a minute old, and more than one call of `get` can wait for the first ones. Cloudflare Workers also need a `compatibility_date` of 2024-10-14 or later. It is only for loads: wait for each change before you answer. */
  readonly waitUntil?: ((work: Promise<void>) => void) | undefined;
}

/**
 * Describes the users of an app, or several kinds.
 *
 * @typeParam User - The attributes of a user.
 * @typeParam Contexts - The attributes of each kind.
 */
export type DescribedContexts<User, Contexts> =
  | {
      /**
       * The attributes of your users, for example `{ plan: ["free", "pro"], country: "text", seats: "number", isOwner: "boolean" }`. A list has all texts that an attribute can have. Leave out `key`, because every user has one.
       *
       * TypeScript then reports a wrong attribute or value that you write in `get`, `forClient` and `where`. It changes nothing while the app runs. If you keep it in a constant, add `as const`. A function that returns the context needs the type `Parameters<typeof louver.get>[1]`, or TypeScript finds no wrong attribute in it.
       */
      readonly user?: User;
      readonly contexts?: never;
    }
  | {
      /** Like `user`, for an app that also has teams or devices: `{ user: { plan: ["free", "pro"] }, team: { size: "number" } }`. Name every kind here. `where` only accepts the attributes of `user`. */
      readonly contexts?: Contexts;
      readonly user?: never;
    };

type DescribedBy<
  User extends Description | undefined,
  Contexts extends Descriptions | undefined,
> = User extends Description ? { readonly user: User } : Contexts;

/**
 * Reads and changes the flags of one environment. Create it with `createLouver`. If you described your users, write `typeof louver` for its type.
 *
 * @typeParam Described - The attributes of each kind, if you described them.
 */
export interface Louver<
  Described extends Descriptions | undefined = undefined,
> {
  /** Returns the value of a flag for one user. It never fails: without flags, you get the default value. The first call waits for the flags, for at most 5 seconds. Later calls answer at once. Only after a pause of more than a minute, one waits up to a second for newer flags. All calls share a value that is an object or a list, so do not change it. A kind or an attribute that is `undefined` counts as missing. */
  readonly get: <Value, Context extends AnyContext<Context> = WrittenContext>(
    flag: FlagDefinition<Value>,
    context?: ContextFor<Described, Context>
  ) => Promise<Value>;
  /** Returns the values of all flags with `clientSide: true` for one user. Pass them to `createClient` or to React as `initial`, so that the first render is correct. */
  readonly forClient: <Context extends AnyContext<Context> = WrittenContext>(
    context?: ContextFor<Described, Context>
  ) => Promise<ServedFlags>;
  /** Returns the changes that a person of your app can make. Your app checks who it is and which role it has. */
  readonly as: (person: Person) => Editor<Described>;
  /**
   * Answers browsers with `createClient`, and other services. They need an SDK key from `createSdkKey`. Give it every `GET`, `POST` and `OPTIONS` request to `/louver/sdk/`:
   *
   * - Next.js: `export const GET = louver.handler` in `app/louver/sdk/[...path]/route.ts`, and the same for `POST` and `OPTIONS`.
   * - Hono: `app.all("/louver/sdk/*", ({ req }) => louver.handler(req.raw))`.
   * - Cloudflare Workers, Deno and Bun: `return await louver.handler(request)` in `fetch`.
   * - `createServer` of Node.js: use an adapter from `Request` to `Response`. It has to cancel the body when the client leaves.
   *
   * If your app has a path before that, such as `/api`, the `url` of the clients has it too.
   *
   * Each client keeps one connection open and gets changes at once, or after `refreshSeconds` if another process made them. It needs no cookie, and it accepts every origin. A request can have up to 64 KiB, with the context and the SDK key. Everybody can send requests to it, so limit them like other public addresses of your app.
   */
  readonly handler: (request: Request) => Promise<Response>;
  /** Loads the flags now. Call it when another process says that it changed them, if 5 seconds are too long. If that fails, `onError` gets the error, and the flags keep their last values. */
  readonly refresh: () => Promise<void>;
}

/**
 * Reads and changes flags in the database of your app. Create one for each environment, and keep it as long as the process runs.
 *
 * @returns The functions to read and to change flags.
 */
export const createLouver = <
  Loaded,
  const User extends Description | undefined = undefined,
  const Contexts extends Descriptions | undefined = undefined,
>({
  database,
  onError = warn,
  refreshSeconds = defaultRefreshSeconds,
  waitUntil,
}: LouverOptions<Loaded> & DescribedContexts<User, Contexts>) => {
  const followed = followDatabase({
    database,
    refreshSeconds,
    waitUntil,
    onError: reportTo(onError),
  });

  const { loadSaved, ready, refresh, ruleset } = followed;

  const change = changeDatabase({ database, followed });

  const louver: Louver<DescribedBy<User, Contexts>> = {
    as: (person) =>
      editorOf(async (step) => await change(step, person), loadSaved),
    forClient: async (context) => {
      await ready();

      return evaluateClientSide(ruleset(), context ?? {});
    },
    get: async (flag, context) => {
      await ready();

      const evaluation = evaluate(ruleset(), flag.key, context ?? {});

      const value =
        evaluation.type === "served" ? flag.parse(evaluation.value) : undefined;

      if (value === undefined) {
        return flag.default;
      }

      return value;
    },
    handler: handlerOf(followed),
    refresh: async () => {
      await refresh();
    },
  };

  return louver;
};
