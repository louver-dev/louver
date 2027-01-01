import type { FlagsRequest } from "@louver/core/ruleset/flags-request";
import { readFlagsRequest } from "@louver/core/ruleset/flags-request";
import { hashOf, isSecret } from "@louver/core/saved/sdk-key";
import { eventsOfFlags, eventsOfRules } from "@louver/core/sdk/events";
import type { Refusal } from "@louver/core/sdk/requests";
import { answers, refusalFor, subjectOf } from "@louver/core/sdk/requests";

import type { followDatabase } from "./follow-database.ts";
import { streamFlags } from "./stream-flags.ts";
import { within } from "./within.ts";

const longestLoad = 5000;

const refuse = (reason: Refusal) => {
  const { headers, json, status } = refusalFor(reason);

  return Response.json(json, { headers, status });
};

const readBody = async ({ body }: Pick<Request, "body">) => {
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";

  for await (const part of body ?? []) {
    bytes += part.length;

    if (bytes > answers.longestBody) {
      break;
    }

    text += decoder.decode(part, { stream: true });
  }

  text += decoder.decode();

  return { text, isTooLong: bytes > answers.longestBody };
};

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

    await ready().arrival;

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
            nextEvent: eventsOfFlags(asked.context),
          }),
          { headers: answers.stream }
        );
  };

  const openForServer = async ({ headers }: Request) => {
    const authorization = headers.get("authorization") ?? "";

    const opened = await openWith(authorization.replace(/^Bearer /iu, ""));

    return opened instanceof Response || opened.kind === "server"
      ? opened
      : refuse("ServerKeyRequired");
  };

  const answerContexts = async (request: Request) => {
    const opened = await openForServer(request);

    return opened instanceof Response
      ? opened
      : new Response(undefined, { status: 204 });
  };

  const answerRules = async (request: Request) => {
    const opened = await openForServer(request);

    return opened instanceof Response
      ? opened
      : new Response(
          streamFlags({
            followed,
            isAllowed: opened.isAllowed,
            nextEvent: eventsOfRules(),
          }),
          { headers: answers.stream }
        );
  };

  return async (request: Request) => {
    const answerOf = {
      contexts: answerContexts,
      flags: answerFlags,
      nothing: () => refuse("NotFound"),
      preflight: () =>
        new Response(undefined, { headers: answers.preflight, status: 204 }),
      rulesets: answerRules,
    };

    return await answerOf[subjectOf(request)](request);
  };
};
