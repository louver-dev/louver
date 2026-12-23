import { once } from "node:events";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

import type { ServedFlags } from "@louver/core/evaluation";
import { expect, vi } from "vite-plus/test";

/** Speaks the protocol of Louver over real HTTP, and misbehaves on demand. The tests of `packages/louver` run the client against the real server. */
export const startServer = async () => {
  const contexts: string[] = [];
  const streams: ServerResponse[] = [];
  let status = 200;

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    response.setHeader("access-control-allow-origin", "*");

    if (request.method === "OPTIONS") {
      response.setHeader(
        "access-control-allow-headers",
        "authorization,content-type"
      );
      response.end();

      return;
    }

    if (request.url !== "/louver/sdk/flags") {
      response.writeHead(404);
      response.end();

      return;
    }

    contexts.push(await text(request));
    response.writeHead(status);

    if (status === 200) {
      response.flushHeaders();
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

  if (address === null || typeof address === "string") {
    throw new Error("the server listens on no port");
  }

  return {
    contexts,
    answerWith: (next: number) => {
      status = next;
    },
    stream: async (index: number) => {
      const response = await vi.waitFor(() => {
        const found = streams[index];

        expect.assert(found);

        return found;
      });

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
        send: (served: ServedFlags) => {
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
