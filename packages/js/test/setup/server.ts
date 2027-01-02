import { once } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

import type { ServedUpdate } from "@louver/core/evaluation";

import { listen } from "./network/listen.ts";

/** An HTTP server that sends flags like Louver. It refuses a request that a browser may only send after a preflight. It can also send errors or close connections. With a `step`, each answer has another status, so a client reports each of them. */
export const startServer = async () => {
  const contexts: string[] = [];
  const streams: ServerResponse[] = [];
  let status = 200;
  let growth = 0;
  let first = "";

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader("access-control-allow-origin", "*");

    if (request.method === "OPTIONS") {
      response.setHeader("access-control-allow-headers", "content-type");

      response.end();

      return;
    }

    const { authorization, "content-type": type = "" } = request.headers;

    const needsPreflight =
      authorization !== undefined || !type.startsWith("text/plain");

    if (request.url !== "/louver/sdk/v1/flags" || needsPreflight) {
      response.writeHead(404);

      response.end();

      return;
    }

    contexts.push(await text(request));

    const answered = status;

    status += growth;

    response.writeHead(answered);

    if (answered === 200) {
      response.flushHeaders();

      response.write(first);

      streams.push(response);
    } else {
      response.end();
    }
  };

  const { stop, url } = await listen((request, response) => {
    void answer(request, response);
  });

  return {
    contexts,
    stop,
    url,
    answerWith: (next: number, step = 0) => {
      status = next;

      growth = step;
    },
    startWith: (event: string) => {
      first = event;
    },
    stream: (index: number) => {
      const response = streams[index];

      if (!response) {
        throw new Error(`the server has no connection ${index} yet`);
      }

      return {
        cut: () => {
          response.destroy();
        },
        end: () => {
          response.end();
        },
        ended: async () => {
          if (!response.closed) {
            await once(response, "close");
          }
        },
        send: (served: ServedUpdate) => {
          response.write(`data: ${JSON.stringify(served)}\n\n`);
        },
        write: (bytes: Uint8Array | string) => {
          response.write(bytes);
        },
      };
    },
  };
};
