import type { ServedUpdate } from "@louver/core/evaluation";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";

import { startServer } from "./server.ts";

/** A connection of a client to a test server, counted from 0. */
export interface Stream {
  readonly index: number;
  readonly url: string;
}

const servers = new Map<string, Awaited<ReturnType<typeof startServer>>>();

const serverAt = (url: string) => {
  const server = servers.get(url);

  if (!server) {
    throw new Error(`no test server listens at ${url}`);
  }

  return server;
};

const open = ({ index, url }: Stream) => serverAt(url).stream(index);

/** Runs tests in Chromium. The commands let them use the test server, which needs Node.js. */
export default defineConfig({
  test: {
    browser: {
      commands: {
        readContexts: (_, url: string) => serverAt(url).contexts,
        answerWith: (_, url: string, status: number) => {
          serverAt(url).answerWith(status);
        },
        endStream: (_, stream: Stream) => {
          open(stream).end();
        },
        findStream: (_, stream: Stream) => {
          open(stream);
        },
        sendFlags: (_, stream: Stream, served: ServedUpdate) => {
          open(stream).send(served);
        },
        startServer: async () => {
          const server = await startServer();

          servers.set(server.url, server);

          return server.url;
        },
        startWith: (_, url: string, served: ServedUpdate) => {
          serverAt(url).startWith(`data: ${JSON.stringify(served)}\n\n`);
        },
        stopServer: async (_, url: string) => {
          await serverAt(url).stop();

          servers.delete(url);
        },
        waitForEnd: async (_, stream: Stream) => {
          await open(stream).ended();
        },
      },
      enabled: true,
      headless: true,
      instances: [{ browser: "chromium" }],
      provider: playwright(),
      screenshotFailures: false,
    },
  },
});
