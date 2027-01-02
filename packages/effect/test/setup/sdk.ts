import type * as Louver from "@louver/effect/Louver";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";

const url = "https://shop.example.com/api/louver/sdk/v1";

/** The user of each browser here. */
export const user = { key: "ada" };

/** Creates an SDK key of each kind. */
export const createKeys = ({
  createSdkKey,
}: Pick<Louver.Editor, "createSdkKey">) =>
  Effect.all(
    {
      client: createSdkKey({ kind: "client", name: "Web" }),
      server: createSdkKey({ kind: "server", name: "Mails" }),
    },
    { concurrency: 1 }
  ).pipe(
    Effect.map(({ client, server }) => ({
      client: Redacted.value(client),
      server: Redacted.value(server),
    }))
  );

/** Makes a request to the address of the SDKs. */
export const requestTo = (path: string, init?: RequestInit) =>
  new Request(`${url}/${path}`, init);

/** Makes a request with any body to the address for browsers. */
export const sendBody = (body: BodyInit) => {
  const init = { body, duplex: "half", method: "POST" };

  return requestTo("flags", init);
};

/** Makes the request of a browser. */
export const askForFlags = (sdkKey: string) =>
  sendBody(`{"context":{"user":{"key":"${user.key}"}},"sdkKey":"${sdkKey}"}`);

/** Makes the request of another service. */
export const askForRules = (sdkKey: string) =>
  requestTo("rulesets", { headers: { authorization: `Bearer ${sdkKey}` } });

/** Makes the request of a service that describes its users. */
export const sendDescription = (sdkKey: string) =>
  requestTo("rulesets", {
    body: '{"user":{"plan":["free","pro"]}}',
    headers: {
      authorization: `Bearer ${sdkKey}`,
      "content-type": "application/json",
    },
    method: "POST",
  });

/** Reads one event after the other. After the last one, `next` returns "the end". */
export const eventsOf = ({ body }: Response) => {
  const reader = body?.getReader();
  const decoder = new TextDecoder();

  return {
    leave: Effect.promise(() => Promise.resolve(reader?.cancel())),
    next: Effect.promise(() => Promise.resolve(reader?.read())).pipe(
      Effect.map((part) =>
        part?.done === false ? decoder.decode(part.value) : "the end"
      )
    ),
  };
};
