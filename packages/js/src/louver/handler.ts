import { evaluateClientSide, updateClientSide } from "@louver/core/evaluate";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { FlagsRequest } from "@louver/core/ruleset/flags-request";
import { readFlagsRequest } from "@louver/core/ruleset/flags-request";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import { updateBetween } from "@louver/core/ruleset/update";
import { hashOf, isSecret } from "@louver/core/saved/sdk-key";

import type { followDatabase } from "./follow-database.ts";
import { streamFlags } from "./stream-flags.ts";
import { within } from "./within.ts";

const longestLoad = 5000;
const longestBody = 65_536;

const fromEveryOrigin = { "access-control-allow-origin": "*" };

const eventStream = {
  ...fromEveryOrigin,
  "cache-control": "no-store",
  "content-type": "text/event-stream",
  "x-accel-buffering": "no",
};

const everyHeader = {
  ...fromEveryOrigin,
  "access-control-allow-headers": "*, authorization",
};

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
  NotFound: { message: "Louver has no such address", status: 404 },
  SdkKeyRejected: {
    message: "Louver does not know this SDK key",
    status: 401,
  },
  ServerKeyRequired: {
    message: "This needs an SDK key of the kind server",
    status: 403,
  },
};

const refuse = (reason: keyof typeof refusals) => {
  const { message, status } = refusals[reason];

  return Response.json(
    { _tag: reason, message },
    { headers: fromEveryOrigin, status }
  );
};

const readBody = async ({ body }: Pick<Request, "body">) => {
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";

  for await (const part of body ?? []) {
    bytes += part.length;

    if (bytes > longestBody) {
      break;
    }

    text += decoder.decode(part, { stream: true });
  }

  text += decoder.decode();

  return { text, isTooLong: bytes > longestBody };
};

const rulesFor = (before: Ruleset | undefined, after: Ruleset) =>
  before === undefined ? after : updateBetween(before, after);

const valuesFor =
  (context: EvaluationContext) =>
  (before: Ruleset | undefined, after: Ruleset) =>
    before === undefined
      ? evaluateClientSide(after, context)
      : updateClientSide(before, after, context);

/**
 * Answers the SDKs that have an SDK key.
 *
 * @param followed - The newest flags.
 * @returns Turns a request into a response.
 */
export const handlerOf = (
  followed: Readonly<ReturnType<typeof followDatabase>>
) => {
  const { ready, refresh, saved } = followed;

  const findKey = (hash: string) =>
    Object.values(saved().sdkKeys).find((key) => key.hash === hash);

  const openWith = async (secret: string) => {
    if (!isSecret(secret)) {
      return refuse("SdkKeyRejected");
    }

    const hash = await hashOf(secret);

    await ready();

    const isCurrent =
      findKey(hash) !== undefined ||
      (await within(longestLoad, refresh(), () => false));

    const key = findKey(hash);

    if (key === undefined) {
      const isCertain = isCurrent && saved().version > 0;

      return refuse(isCertain ? "SdkKeyRejected" : "FlagsMissing");
    }

    return { kind: key.kind, isAllowed: () => findKey(hash) !== undefined };
  };

  const answerFlags = async (request: Request) => {
    let body: Awaited<ReturnType<typeof readBody>>;

    try {
      body = await readBody(request);
    } catch {
      return refuse("BodyMissing");
    }

    if (body.isTooLong) {
      return refuse("BodyTooLong");
    }

    let asked: FlagsRequest;

    try {
      asked = readFlagsRequest(body.text);
    } catch {
      return refuse("BodyInvalid");
    }

    const opened = await openWith(asked.sdkKey);

    return opened instanceof Response
      ? opened
      : new Response(
          streamFlags({
            followed,
            isAllowed: opened.isAllowed,
            updateFor: valuesFor(asked.context),
          }),
          { headers: eventStream }
        );
  };

  const answerRules = async ({ headers }: Request) => {
    const authorization = headers.get("authorization") ?? "";

    const opened = await openWith(authorization.replace(/^Bearer /iu, ""));

    if (opened instanceof Response) {
      return opened;
    }

    return opened.kind === "server"
      ? new Response(
          streamFlags({
            followed,
            isAllowed: opened.isAllowed,
            updateFor: rulesFor,
          }),
          { headers: eventStream }
        )
      : refuse("ServerKeyRequired");
  };

  return async (request: Request) => {
    const { pathname } = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(undefined, { headers: everyHeader, status: 204 });
    }

    if (request.method === "POST" && pathname.endsWith("/louver/sdk/flags")) {
      return await answerFlags(request);
    }

    if (request.method === "GET" && pathname.endsWith("/louver/sdk/rulesets")) {
      return await answerRules(request);
    }

    return refuse("NotFound");
  };
};
