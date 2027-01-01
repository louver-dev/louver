import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

import type { Louver } from "@louver/js";
import { onTestFinished } from "vite-plus/test";

import { listen } from "#test/setup/listen.ts";

const sendRest = async (
  reader: ReadableStreamDefaultReader<Uint8Array>,
  outgoing: ServerResponse
): Promise<void> => {
  const { done, value } = await reader.read();

  if (done) {
    outgoing.end();

    return;
  }

  outgoing.write(value);

  await sendRest(reader, outgoing);
};

/** Serves the handler with Node.js, as an app does it. `onLeave` runs when a client ends its connection. */
export const serveHandler = async (
  { handler }: Pick<Louver, "handler">,
  onLeave?: () => void
) => {
  const answer = async (
    incoming: IncomingMessage,
    outgoing: ServerResponse
  ) => {
    const { body, headers, status } = await handler(
      new Request(`http://localhost${incoming.url}`, {
        headers: { authorization: incoming.headers.authorization ?? "" },
        ...(incoming.method !== "GET" && {
          body: await text(incoming),
          method: incoming.method ?? "",
        }),
      })
    );

    outgoing.writeHead(status, Object.fromEntries(headers));

    const reader = body?.getReader();

    if (reader === undefined) {
      outgoing.end();

      return;
    }

    outgoing.once("close", () => {
      void reader.cancel();

      onLeave?.();
    });

    await sendRest(reader, outgoing);
  };

  const { stop, url } = await listen((incoming, outgoing) => {
    void answer(incoming, outgoing);
  });

  onTestFinished(stop);

  return `${url}/api`;
};
