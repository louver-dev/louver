import type { ServedUpdate } from "@louver/core/evaluation";
import type { WrittenContext } from "@louver/core/ruleset/context";
import { sdkPath } from "@louver/core/sdk/address";

import type { Session } from "./connection.ts";
import { follow } from "./connection.ts";

const refusals = {
  400: "The context is not valid. Each kind needs a `key`",
  401: "Louver does not know this SDK key",
  413: "The context is too long",
};

/** The app that serves the flags, and the key for it. */
export interface ConnectionOptions {
  /** The address of the app that serves the flags, for example `https://louver.example.com`. */
  readonly url: string;
  /** An SDK key with the kind `client`. This key is public. */
  readonly sdkKey: string;
}

const isServedFlags = (value: unknown): value is ServedUpdate =>
  value instanceof Object &&
  "flags" in value &&
  value.flags instanceof Object &&
  !Array.isArray(value.flags);

/**
 * Loads the flags of one context and gets changes.
 *
 * @returns A function that ends the connection.
 */
export const followFlags = ({
  context,
  onFlags,
  sdkKey,
  url,
  ...session
}: ConnectionOptions &
  Pick<Session, "onError" | "onRefused"> & {
    readonly context: WrittenContext;
    readonly onFlags: (served: ServedUpdate) => void;
  }) =>
  follow({
    ...session,
    onData: (data) => {
      const served: unknown = JSON.parse(data);

      if (!isServedFlags(served)) {
        throw new Error("Louver answered without flags");
      }

      onFlags(served);
    },
    url: `${url.replace(/\/$/u, "")}${sdkPath}/flags`,
    init: { body: JSON.stringify({ context, sdkKey }), method: "POST" },
    refusals,
  });
