import { readUpdate } from "@louver/core/ruleset/read-update";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";

import { follow } from "#js/connection.ts";

import { readerOf } from "./reader.ts";
import type { OnError } from "./report-to.ts";
import { reportTo } from "./report-to.ts";
import { within } from "./within.ts";

const firstWait = 5000;
const ownComputer = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;

const refusals = {
  401: "Louver does not know this SDK key. Create a new one and restart the app",
  403: "This SDK key is for browsers. Create one of the kind `server` and restart the app",
};

/** The settings of `createLouver` for flags from a Louver server. */
export interface RemoteOptions {
  /** The address of a Louver server, or of another app with `handler`, for example `https://louver.example.com`. If that app has a path before `/louver/sdk/`, such as `/api`, add it here. `createLouver` throws an error if this is not a whole address. */
  readonly url: string;
  /** An SDK key of the kind `server`. It is secret, because it can read all rules. `createLouver` throws an error if it is empty or has other characters than an SDK key. */
  readonly sdkKey: string;
  /** Leave it out if you pass `url` and `sdkKey`. */
  readonly database?: never;
  /** Called when the connection is lost or Louver rejects the SDK key. The flags keep their last values, and it connects again unless Louver rejected the key. Also called once if the key goes to another computer without encryption. It can be async. By default, Louver writes a warning to the console. */
  readonly onError?: OnError | undefined;
}

const readKey = (sdkKey = "") => {
  const key = sdkKey.trim();

  if (!/^[\w-]+$/u.test(key)) {
    throw new TypeError("`sdkKey` is not an SDK key of Louver");
  }

  return key;
};

const followServer = ({
  onError,
  sdkKey,
  url,
}: Pick<RemoteOptions, "sdkKey" | "url"> & {
  readonly onError: (error: Error) => void;
}) => {
  const { hostname, protocol } = new URL(url);
  const authorization = `Bearer ${readKey(sdkKey)}`;
  const loaded = Promise.withResolvers<boolean>();
  let ruleset: Ruleset = rulesetOf(nothingSaved);
  let isClosed = false;
  let stop: (() => void) | undefined;
  let firstFlags: Promise<boolean> | undefined;

  const finish = () => {
    loaded.resolve(true);
  };

  const warnAboutHttp = () => {
    if (protocol === "http:" && !ownComputer.test(hostname)) {
      onError(
        new Error(
          `The SDK key goes to ${hostname} without encryption. Use https, because this key can read all rules`
        )
      );
    }
  };

  const connect = () => {
    stop = follow({
      onError,
      refusals,
      url: `${url.replace(/\/$/u, "")}/louver/sdk/rulesets`,
      init: { headers: { authorization } },
      onData: (data) => {
        ruleset = applyUpdate(ruleset, readUpdate(data));

        finish();
      },
      onRefused: finish,
    });

    warnAboutHttp();
  };

  return {
    close: () => {
      isClosed = true;

      stop?.();

      finish();
    },
    ready: async () => {
      if (!isClosed && stop === undefined) {
        connect();
      }

      firstFlags ??= within(firstWait, loaded.promise, () => false);

      await firstFlags;
    },
    ruleset: () => ruleset,
  };
};

/**
 * Keeps the newest flags from a Louver server over one connection. It connects when somebody asks for the flags for the first time.
 *
 * @returns The functions to read flags. They wait for the first flags, for at most 5 seconds after the first call. `close` ends the connection.
 */
export const louverOnServer = ({ onError, sdkKey, url }: RemoteOptions) => {
  const report = reportTo(url, onError);

  const followed = followServer({
    onError: (error) => {
      void report(error);
    },
    sdkKey,
    url,
  });

  return { ...readerOf(followed), close: followed.close };
};
