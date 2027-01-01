import { readUpdate } from "@louver/core/ruleset/read-update";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { contextsRequest } from "@louver/core/sdk/contexts-request";
import { refusals, rulesRequest } from "@louver/core/sdk/rules-request";

import { follow } from "#js/connection.ts";
import { warnAbout } from "#js/store.ts";

import { describeUsers } from "./describe-users.ts";
import { readerOf } from "./reader.ts";
import type { OnError } from "./report-to.ts";
import { reportTo } from "./report-to.ts";
import { within } from "./within.ts";

const firstWait = 5000;

/** The settings of `createLouver` for flags from a Louver server. */
export interface RemoteOptions {
  /** The address of a Louver server, or of another app with `handler`, for example `https://louver.example.com`. If that app has a path before `/louver/sdk/`, such as `/api`, add it here. `createLouver` throws an error if this is not a whole address. */
  readonly url: string;
  /** An SDK key of the kind `server`. It is secret, because it can read all rules. `createLouver` throws an error if it is empty or has other characters than an SDK key. */
  readonly sdkKey: string;
  /** Leave it out if you pass `url` and `sdkKey`. */
  readonly database?: never;
  /** Called when the connection is lost, Louver does not answer at `url`, or it rejects the SDK key. If the same error comes back at each new attempt, it is called only once, until new flags arrive. The flags keep their last values, and it connects again unless Louver rejected the key. Also called if Louver did not get the description in `user` or `contexts`. That does not change the flags. Also called once if the key goes to another computer without encryption. It can be async. By default, Louver writes a warning to the console. */
  readonly onError?: OnError | undefined;
}

const followServer = ({
  onError,
  sdkKey,
  url,
  ...described
}: Parameters<typeof contextsRequest>[1] &
  Pick<RemoteOptions, "sdkKey" | "url"> & {
    readonly onError: (error: Error) => void;
  }) => {
  const request = rulesRequest({ sdkKey, url });
  const description = contextsRequest(url, described);

  const users =
    description && describeUsers({ ...description, key: request.key }, onError);

  const loaded = Promise.withResolvers<boolean>();
  let ruleset: Ruleset = rulesetOf(nothingSaved);
  let isReady = false;
  let stop: (() => void) | undefined;
  let firstFlags: Promise<boolean> | undefined;

  const finish = () => {
    isReady = true;

    loaded.resolve(true);
  };

  const connect = () => {
    stop = follow({
      refusals,
      url: request.url,
      init: { headers: { authorization: `Bearer ${request.key}` } },
      onData: (data) => {
        ruleset = applyUpdate(ruleset, readUpdate(data));

        finish();

        users?.start();
      },
      onError: (error) => {
        users?.stop();

        onError(error);
      },
      onRefused: finish,
    });

    if (request.warning !== undefined) {
      onError(new Error(request.warning));
    }
  };

  return {
    close: () => {
      stop?.();

      users?.stop();

      finish();
    },
    ready: () => {
      if (isReady) {
        return {};
      }

      if (stop === undefined) {
        connect();
      }

      firstFlags ??= within(firstWait, loaded.promise, () => {
        finish();

        return true;
      });

      return { arrival: firstFlags };
    },
    ruleset: () => ruleset,
  };
};

/**
 * Keeps the newest flags from a Louver server over one connection. It connects when somebody asks for the flags for the first time.
 *
 * @returns The functions to read flags. They wait for the first flags, for at most 5 seconds after the first call. `close` ends the connection.
 */
export const louverOnServer = ({
  sdkKey,
  url,
  onError = warnAbout(url),
  ...described
}: Parameters<typeof contextsRequest>[1] & RemoteOptions) => {
  const report = reportTo(url, onError);

  const followed = followServer({
    onError: (error) => {
      void report(error);
    },
    sdkKey,
    url,
    ...described,
  });

  return { ...readerOf(followed), close: followed.close };
};
