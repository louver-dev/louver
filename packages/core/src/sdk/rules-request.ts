import type {
  Description,
  Descriptions,
} from "#core/description/description.ts";

import { sdkPath } from "./address.ts";

const longestBody = 1_048_576;
const ownComputer = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;

interface RulesRequest {
  readonly init: {
    readonly body?: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly method?: "POST";
  };
  readonly refusals: Readonly<Partial<Record<number, string>>>;
}

const readKey = (sdkKey = "") => {
  const key = sdkKey.trim();

  if (!/^[\w-]+$/u.test(key)) {
    throw new TypeError("`sdkKey` is not an SDK key of Louver");
  }

  return key;
};

const isTooLong = (text: string) =>
  new TextEncoder().encode(text).length > longestBody;

const refusals = {
  401: "Louver does not know this SDK key. Create a new one and restart the app",
  403: "This SDK key is for browsers. Create one of the kind `server` and restart the app",
};

const tooLong =
  "The description of your users has more than 1 MiB, so Louver does not get it. Describe an attribute with many values as `text`";

const notJson =
  "Louver cannot send the description of your users, because it is not JSON. An attribute is `text`, `number`, `boolean`, or a list of texts";

const readDescription = (described: Descriptions) => {
  try {
    const body = JSON.stringify(described);

    return isTooLong(body) ? { problem: tooLong } : { body };
  } catch {
    return { problem: notJson };
  }
};

const firstRefusal = 400;
const numberOfRefusals = 100;

const refusalsOfDescription = Object.fromEntries(
  Array.from({ length: numberOfRefusals }, (_, index) => {
    const status = firstRefusal + index;

    return [
      status,
      `Louver did not get the description of your users, because a \`POST\` to its address had the status ${status}. The flags still arrive, and the next connection tries it again. If it never works, update Louver there, and allow \`POST\` in each proxy and route on the way`,
    ];
  })
);

/**
 * Prepares the request for the rules of a server. It throws a `TypeError` if the address or the key cannot be right.
 *
 * With a description of the users, the request is a `POST` and has it as the body. Louver stores it and sends the rules in any case.
 *
 * @returns The whole address, the `request`, and `warnings` for the developer: that the key goes to another computer without encryption, or that the request cannot have the description. Each request has its `refusals`: what to tell the developer, by the status that ends its connection for good. If there is a description, the `fallback` is the same request without it. Use that one at once if something refuses the first, such as a proxy that allows only `GET`, and tell the developer why as soon as it works. Start a later connection with `request` again, because the refusal can be a short fault.
 */
export const rulesRequest = ({
  contexts,
  sdkKey,
  url,
  user,
}: {
  readonly contexts?: Descriptions | undefined;
  readonly sdkKey: string;
  readonly url: string;
  readonly user?: Description | undefined;
}) => {
  const { hostname, protocol } = new URL(url);
  const isReadable = protocol === "http:" && !ownComputer.test(hostname);

  const authorization = `Bearer ${readKey(sdkKey)}`;
  const described = contexts ?? (user && { user });
  const { body, problem } = described ? readDescription(described) : {};

  const plain: RulesRequest = {
    init: { headers: { authorization } },
    refusals,
  };

  const requests: {
    readonly fallback?: RulesRequest;
    readonly request: RulesRequest;
  } =
    body === undefined
      ? { request: plain }
      : {
          fallback: plain,
          request: {
            init: {
              body,
              headers: { authorization, "content-type": "application/json" },
              method: "POST",
            },
            refusals: refusalsOfDescription,
          },
        };

  return {
    ...requests,
    url: `${url.replace(/\/$/u, "")}${sdkPath}/rulesets`,
    warnings: [
      ...(isReadable
        ? [
            `The SDK key goes to ${hostname} without encryption. Use https, because this key can read all rules`,
          ]
        : []),
      ...(problem === undefined ? [] : [problem]),
    ],
  };
};
