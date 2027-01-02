import { readUpdate } from "@louver/core/ruleset/read-update";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { applyUpdate } from "@louver/core/ruleset/update";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import { rulesRequest } from "@louver/core/sdk/rules-request";

import { RefusedError, follow } from "#js/connection.ts";
import { warnAbout } from "#js/store.ts";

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
  /** Called when the connection is lost, Louver does not answer at `url`, or it rejects the SDK key. If the same error comes back at each new attempt, it is called only once, until new flags arrive. The flags keep their last values, and it connects again unless Louver rejected the key. Also called once if Louver does not get the description in `user` or `contexts`, or cannot use it. That does not change the flags. Also called once if the key goes to another computer without encryption. It can be async. By default, Louver writes a warning to the console. */
  readonly onError?: OnError | undefined;
}

const followServer = ({
  onError,
  ...options
}: Parameters<typeof rulesRequest>[0] & {
  readonly onError: (error: Error) => void;
}) => {
  const { fallback, request, url, warnings } = rulesRequest(options);

  const loaded = Promise.withResolvers<boolean>();
  let ruleset: Ruleset = rulesetOf(nothingSaved);
  let isReady = false;
  let refusal = "";
  const told = new Set<string>();
  let stop: (() => void) | undefined;
  let firstFlags: Promise<boolean> | undefined;

  const finish = () => {
    isReady = true;

    loaded.resolve(true);
  };

  const tellOnce = (problem: string) => {
    if (!told.has(problem)) {
      told.add(problem);

      onError(new Error(problem));
    }
  };

  const connect = (start: typeof request) => {
    let next = start;

    const instead = () => (next === fallback ? undefined : fallback);

    stop = follow({
      url,
      get init() {
        return next.init;
      },
      get refusals() {
        return next.refusals;
      },
      onData: (data) => {
        const update = readUpdate(data);

        if (update.problem !== undefined) {
          tellOnce(update.problem);

          return;
        }

        ruleset = applyUpdate(ruleset, update);

        next = request;

        finish();

        if (refusal !== "") {
          tellOnce(refusal);
        }
      },
      onError: (error) => {
        if (instead() !== undefined && error instanceof RefusedError) {
          refusal = error.message;

          return;
        }

        onError(error);
      },
      onRefused: () => {
        const other = instead();

        if (other === undefined) {
          finish();

          return;
        }

        connect(other);
      },
    });
  };

  return {
    close: () => {
      stop?.();

      finish();
    },
    ready: () => {
      if (isReady) {
        return {};
      }

      if (stop === undefined) {
        connect(request);

        for (const warning of warnings) {
          tellOnce(warning);
        }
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
  onError,
  ...options
}: Pick<RemoteOptions, "onError"> & Parameters<typeof rulesRequest>[0]) => {
  const report = reportTo(options.url, onError ?? warnAbout(options.url));

  const followed = followServer({
    onError: (error) => {
      void report(error);
    },
    ...options,
  });

  return { ...readerOf(followed), close: followed.close };
};
