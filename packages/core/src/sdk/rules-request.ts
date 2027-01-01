import { sdkPath } from "./address.ts";

const ownComputer = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;

const readKey = (sdkKey = "") => {
  const key = sdkKey.trim();

  if (!/^[\w-]+$/u.test(key)) {
    throw new TypeError("`sdkKey` is not an SDK key of Louver");
  }

  return key;
};

/** What to tell the developer, by the status that ends the connection for good. */
export const refusals = {
  401: "Louver does not know this SDK key. Create a new one and restart the app",
  403: "This SDK key is for browsers. Create one of the kind `server` and restart the app",
};

/**
 * Prepares the request for the rules of a server. It throws a `TypeError` if the address or the key cannot be right.
 *
 * @returns The whole address, the key without spaces around it, and a `warning` if the key goes to another computer without encryption.
 */
export const rulesRequest = ({
  sdkKey,
  url,
}: {
  readonly sdkKey: string;
  readonly url: string;
}) => {
  const { hostname, protocol } = new URL(url);
  const isReadable = protocol === "http:" && !ownComputer.test(hostname);

  return {
    key: readKey(sdkKey),
    url: `${url.replace(/\/$/u, "")}${sdkPath}/rulesets`,
    warning: isReadable
      ? `The SDK key goes to ${hostname} without encryption. Use https, because this key can read all rules`
      : undefined,
  };
};
