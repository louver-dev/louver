import type { ServedUpdate } from "@louver/core/evaluation";
import { vi } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";

import type { Answer, Instruction, Stream } from "./browser.config.ts";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    readonly answerWith: (url: string, answer: Answer) => Promise<void>;
    readonly closeTab: (tab: string) => Promise<void>;
    readonly endStream: (stream: Stream) => Promise<void>;
    readonly findStream: (stream: Stream) => Promise<void>;
    readonly instructTab: (
      tab: string,
      instruction: Instruction
    ) => Promise<void>;
    readonly openTab: (url: string) => Promise<string>;
    readonly readContexts: (url: string) => Promise<readonly string[]>;
    readonly readTitle: (tab: string) => Promise<string>;
    readonly sendFlags: (stream: Stream, served: ServedUpdate) => Promise<void>;
    readonly showTab: (tab: string) => Promise<void>;
    readonly startServer: () => Promise<string>;
    readonly startWith: (url: string, served: ServedUpdate) => Promise<void>;
    readonly stopServer: (url: string) => Promise<void>;
    readonly waitForEnd: (stream: Stream) => Promise<void>;
  }
}

/** Starts the test server for a test that runs in a browser. */
export const startServer = async () => {
  const url = await commands.startServer();

  return {
    answerWith: async (status: number, step = 0) => {
      await commands.answerWith(url, { status, step });
    },
    contexts: async () => await commands.readContexts(url),
    startWith: async (served: ServedUpdate) => {
      await commands.startWith(url, served);
    },
    stop: async () => {
      await commands.stopServer(url);
    },
    stream: async (index: number) => {
      const stream: Stream = { index, url };

      await vi.waitFor(
        async () => {
          await commands.findStream(stream);
        },
        { timeout: 10_000 }
      );

      return {
        end: async () => {
          await commands.endStream(stream);
        },
        ended: async () => {
          await commands.waitForEnd(stream);
        },
        send: async (served: ServedUpdate) => {
          await commands.sendFlags(stream, served);
        },
      };
    },
    url,
  };
};
