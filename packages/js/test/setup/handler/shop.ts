import type { ServedUpdate } from "@louver/core/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import { nothingSaved, rulesetOf } from "@louver/core/saved";
import type { Louver } from "@louver/js";
import { createLouver } from "@louver/js";

import { createMemory } from "#test/setup/memory.ts";

export const admin = { id: "1", role: "admin" } as const;

const url = "https://shop.example.com/api";

/** An app with an SDK key of each kind. `startOther` starts another process on the same database. `beforeLoad` runs before each load there, and `loads` counts them. */
export const openShop = async () => {
  const { database, saved } = createMemory();
  const louver = createLouver({ database });
  const people = louver.as(admin);
  let loads = 0;

  return {
    louver,
    people,
    client: await people.createSdkKey({ kind: "client", name: "Web" }),
    hashes: () => Object.values(saved()?.sdkKeys ?? {}).map(({ hash }) => hash),
    loads: () => loads,
    rules: () => rulesetOf(saved() ?? nothingSaved),
    server: await people.createSdkKey({ kind: "server", name: "Mails" }),
    startOther: ({
      beforeLoad,
      refreshSeconds,
    }: {
      readonly beforeLoad?: () => Promise<void>;
      readonly refreshSeconds?: number;
    } = {}) =>
      createLouver({
        refreshSeconds,
        database: {
          load: async () => {
            loads += 1;

            await beforeLoad?.();

            return await database.load();
          },
          save: database.save,
        },
      }),
  };
};

/** Sends the request of a browser. */
export const askForFlags = async (
  { handler }: Pick<Louver, "handler">,
  sdkKey: string,
  context: EvaluationContext = {}
) =>
  await handler(
    new Request(`${url}/louver/sdk/v1/flags`, {
      body: JSON.stringify({ context, sdkKey }),
      method: "POST",
    })
  );

/** Sends the request of another service. */
export const askForRules = async (
  { handler }: Pick<Louver, "handler">,
  sdkKey: string
) =>
  await handler(
    new Request(`${url}/louver/sdk/v1/rulesets`, {
      headers: { authorization: `Bearer ${sdkKey}` },
    })
  );

/** Reads one event after the other. */
export const eventsOf = ({
  body,
}: {
  readonly body: {
    readonly getReader: () => ReadableStreamDefaultReader<Uint8Array>;
  } | null;
}) => {
  const reader = body?.getReader();
  const decoder = new TextDecoder();

  return {
    leave: async () => {
      await reader?.cancel();
    },
    next: async () => {
      const part = await reader?.read();

      return part?.done === false ? decoder.decode(part.value) : "the end";
    },
  };
};

export const eventWith = (served: ServedUpdate) =>
  `data: ${JSON.stringify(served)}\n\n`;

/** A request with a body of 10 MB. `sent` tells how much of it somebody read. */
export const endlessBody = () => {
  const part = new TextEncoder().encode(" ".repeat(100_000));
  let sent = 0;

  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull: (controller) => {
      controller.enqueue(part);

      sent += part.length;

      if (sent === 10_000_000) {
        controller.close();
      }
    },
  });

  return {
    init: { body, duplex: "half", method: "POST" },
    sent: () => sent,
  };
};

/** A request with the longest body, in two parts. The first part ends in the middle of the first "ü". */
export const longestBody = (sdkKey: string, context: EvaluationContext) => {
  const encoder = new TextEncoder();
  const text = JSON.stringify({ context, sdkKey });
  const bytes = new Uint8Array(65_536).fill(encoder.encode(" ")[0] ?? 0);

  bytes.set(encoder.encode(text));

  const middle = encoder.encode(text.slice(0, text.indexOf("ü"))).length + 1;

  return {
    body: new ReadableStream<Uint8Array<ArrayBuffer>>({
      start: (controller) => {
        controller.enqueue(bytes.slice(0, middle));

        controller.enqueue(bytes.slice(middle));

        controller.close();
      },
    }),
    duplex: "half",
    method: "POST",
  };
};

/** A request whose body breaks off. */
export const brokenBody = () => ({
  body: new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull: (controller) => {
      controller.error(new Error("aborted"));
    },
  }),
  duplex: "half",
  method: "POST",
});
