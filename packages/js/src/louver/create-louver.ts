import type { Person } from "@louver/core/change/step";
import { takePerson } from "@louver/core/change/step";
import type { DescribedBy } from "@louver/core/description/context-for";
import type {
  DescribedContexts,
  Description,
  Descriptions,
} from "@louver/core/description/description";

import type { Client } from "#js/client.ts";

import { changeDatabase } from "./change-database.ts";
import type { Editor } from "./editor.ts";
import { editorOf } from "./editor.ts";
import type { FlagDatabase } from "./follow-database.ts";
import { followDatabase } from "./follow-database.ts";
import { handlerOf } from "./handler.ts";
import type { RemoteOptions } from "./louver-on-server.ts";
import { louverOnServer } from "./louver-on-server.ts";
import type { FlagReader } from "./reader.ts";
import { readerOf } from "./reader.ts";
import type { OnError } from "./report-to.ts";
import { reportTo } from "./report-to.ts";

const defaultRefreshSeconds = 5;

/**
 * The settings of `createLouver`.
 *
 * @typeParam Loaded - What the database returns. Louver checks it.
 */
export interface LouverOptions<Loaded> {
  /** Where your app keeps the flags. */
  readonly database: FlagDatabase<Loaded>;
  /** Leave it out if you pass `database`. */
  readonly url?: never;
  /** Leave it out if you pass `database`. */
  readonly sdkKey?: never;
  /** After this time, the next `get` loads the flags again in the background. While a client of `handler` is connected, Louver loads them each time after this time, for all clients together, but at most once per second. Defaults to 5. */
  readonly refreshSeconds?: number | undefined;
  /** Called when Louver cannot load the flags or keep a load alive: with the error of `load`, or with a `DamagedFlagsError` from `@louver/js/errors`. The flags keep their last values. It can be async. By default, Louver writes a warning to the console. It leaves out the message of an error from your code, because it can contain data of your users. */
  readonly onError?: OnError | undefined;
  /** Keeps a load alive that is not ready when your app answers a request. Only Cloudflare Workers and similar platforms need it, because they stop all work after the answer. Pass `waitUntil` from `cloudflare:workers` there, not `ctx.waitUntil` without its `ctx`. Without it, the flags there are often a minute old, and more than one call of `get` can wait for the first ones. Cloudflare Workers also need a `compatibility_date` of 2024-10-14 or later. It is only for loads: wait for each change before you answer. */
  readonly waitUntil?: ((work: Promise<void>) => void) | undefined;
}

/**
 * Reads and changes the flags of one environment. Create it with `createLouver`. If you described your users, write `typeof louver` for its type.
 *
 * @typeParam Described - The attributes of each kind, if you described them.
 */
export interface Louver<
  Described extends Descriptions | undefined = undefined,
> extends FlagReader<Described> {
  /** Returns the changes that a person of your app can make. Your app checks who it is and which role it has. Louver reads the id and the role once, here. Call it again if the role changes. */
  readonly as: (person: Person) => Editor<Described>;
  /**
   * Answers browsers with `createClient`, and other services. They need an SDK key from `createSdkKey`. Give it every `GET`, `POST`, `PUT` and `OPTIONS` request to `/louver/sdk/`:
   *
   * - Next.js: `export const GET = louver.handler` in `app/louver/sdk/[...path]/route.ts`, and the same for `POST`, `PUT` and `OPTIONS`.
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

const inDatabase = <Loaded>({
  database,
  onError,
  refreshSeconds = defaultRefreshSeconds,
  waitUntil,
}: LouverOptions<Loaded>) => {
  const followed = followDatabase({
    database,
    refreshSeconds,
    waitUntil,
    onError: reportTo("the database", onError),
  });

  const { loadSaved, refresh } = followed;

  const change = changeDatabase({ database, followed });

  return {
    ...readerOf(followed),
    as: (person: Person) => {
      const taken = takePerson(person);

      return editorOf(async (step) => await change(step, taken), loadSaved);
    },
    handler: handlerOf(followed),
    refresh: async () => {
      await refresh();
    },
  };
};

/**
 * Reads and changes flags in the database of your app, or reads the flags of a Louver server. Create one for each environment, and keep it as long as the process runs.
 *
 * @typeParam Loaded - What the database returns.
 * @typeParam User - The attributes of a user.
 * @typeParam Contexts - The attributes of each kind.
 * @param options - Where the flags are, and what your users look like.
 * @returns The functions to read and to change the flags.
 */
export function createLouver<
  Loaded,
  const User extends Description | undefined = undefined,
  const Contexts extends Descriptions | undefined = undefined,
>(
  options: LouverOptions<Loaded> & DescribedContexts<User, Contexts>
): Louver<DescribedBy<User, Contexts>>;
/**
 * Reads the flags of a Louver server, or of another app with `handler`.
 *
 * The first `get` or `forClient` opens a connection. It stays open, so that changes arrive at once. Use this in a process that keeps running. Cloudflare Workers and similar platforms end a connection after the answer, so read the flags from your `database` there.
 *
 * @typeParam User - The attributes of a user.
 * @typeParam Contexts - The attributes of each kind.
 * @param options - Where the server is, and what your users look like.
 * @returns The functions to read the flags, and `close` to end the connection.
 */
export function createLouver<
  const User extends Description | undefined = undefined,
  const Contexts extends Descriptions | undefined = undefined,
>(
  options: RemoteOptions & DescribedContexts<User, Contexts>
): Pick<Client, "close"> &
  Pick<Louver<DescribedBy<User, Contexts>>, "forClient" | "get">;
export function createLouver<
  Loaded,
  User extends Description | undefined,
  Contexts extends Descriptions | undefined,
>(
  options: DescribedContexts<User, Contexts> &
    (LouverOptions<Loaded> | RemoteOptions)
) {
  if (options.database === undefined) {
    return louverOnServer(options);
  }

  const louver: Louver<DescribedBy<User, Contexts>> = inDatabase(options);

  return louver;
}
