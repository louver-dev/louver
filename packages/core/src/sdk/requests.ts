import { sdkPath } from "./address.ts";

const longestBody = 65_536;
const fromEveryOrigin = { "access-control-allow-origin": "*" };

const refusals = {
  BodyInvalid: {
    message:
      "The body needs an `sdkKey`, and a `context` with a key for each kind",
    status: 400,
  },
  BodyMissing: {
    message: "The body did not arrive, or the app read it before Louver",
    status: 408,
  },
  BodyTooLong: { message: "The body is longer than 64 KiB", status: 413 },
  FlagsMissing: {
    message: "Louver has no flags now. Try again later",
    status: 503,
  },
  NotFound: {
    message: `Louver has no such address. Use GET at …${sdkPath}/rulesets, POST at …${sdkPath}/flags or PUT at …${sdkPath}/contexts`,
    status: 404,
  },
  SdkKeyRejected: {
    message: "Louver does not know this SDK key",
    status: 401,
  },
  ServerKeyRequired: {
    message: "This needs an SDK key of the kind server",
    status: 403,
  },
};

/** Why an SDK gets no flags. */
export type Refusal = keyof typeof refusals;

/**
 * Says what to answer an SDK that gets no flags.
 *
 * @param reason - Why it gets none.
 * @returns The status, the headers and the JSON of the answer.
 */
export const refusalFor = (reason: Refusal) => {
  const { message, status } = refusals[reason];

  return { status, headers: fromEveryOrigin, json: { _tag: reason, message } };
};

/** What an app has to know to answer SDKs. `longestBody` is in bytes. `stream` and `preflight` are the headers of the answers, and all pages can read them. */
export const answers = {
  longestBody,
  preflight: {
    ...fromEveryOrigin,
    "access-control-allow-headers": "*, authorization",
  },
  stream: {
    ...fromEveryOrigin,
    "cache-control": "no-store",
    "content-type": "text/event-stream",
    "x-accel-buffering": "no",
  },
};

/**
 * Tells what a request asks for. The address can have any path before `/louver/sdk/`.
 *
 * @returns `preflight` if a browser asks whether it may send a request, `flags` for the values of one user, `rulesets` for all rules, `contexts` if an app describes its users, and `nothing` for other addresses.
 */
export const subjectOf = ({
  method,
  url,
}: {
  readonly method: string;
  readonly url: string;
}) => {
  const [path = ""] = url.split(/[?#]/u, 1);

  if (method === "OPTIONS") {
    return "preflight";
  }

  if (method === "POST" && path.endsWith(`${sdkPath}/flags`)) {
    return "flags";
  }

  if (method === "PUT" && path.endsWith(`${sdkPath}/contexts`)) {
    return "contexts";
  }

  return method === "GET" && path.endsWith(`${sdkPath}/rulesets`)
    ? "rulesets"
    : "nothing";
};
