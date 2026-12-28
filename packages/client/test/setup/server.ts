import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";

import type { ServedUpdate } from "@louver/core/evaluation";

const isPort = (
  address: ReturnType<ReturnType<typeof createServer>["address"]>
): address is AddressInfo => typeof address === "object" && address !== null;

/** An HTTP server that sends flags like Louver. It refuses a request that a browser may only send after a preflight. It can also send errors or close connections. */
export const startServer = async () => {
  const contexts: string[] = [];
  const streams: ServerResponse[] = [];
  let status = 200;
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

    if (request.url !== "/louver/sdk/flags" || needsPreflight) {
      response.writeHead(404);

      response.end();

      return;
    }

    contexts.push(await text(request));

    response.writeHead(status);

    if (status === 200) {
      response.flushHeaders();

      response.write(first);

      streams.push(response);
    } else {
      response.end();
    }
  };

  const server = createServer((request, response) => {
    void answer(request, response);
  });

  await once(server.listen(0, "127.0.0.1"), "listening");

  const address = server.address();

  if (!isPort(address)) {
    throw new Error("the server listens on no port");
  }

  return {
    contexts,
    answerWith: (next: number) => {
      status = next;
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
    stop: async () => {
      server.closeAllConnections();

      server.close();

      await once(server, "close");
    },
    url: `http://127.0.0.1:${address.port}`,
  };
};
