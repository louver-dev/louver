import type { ServedUpdate } from "@louver/core/evaluation";
import { defineConfig } from "vite-plus";
import { playwright } from "vite-plus/test/browser-playwright";
import type { BrowserCommandContext } from "vite-plus/test/node";

import { startServer } from "./server.ts";

/** A connection of a client to a test server, counted from 0. */
export interface Stream {
  readonly index: number;
  readonly url: string;
}

/** The next status of the test server, and what it adds after each answer. */
export interface Answer {
  readonly status: number;
  readonly step: number;
}

/** A command of the Chrome DevTools Protocol for the page in a tab. */
export interface Instruction {
  readonly method: string;
  readonly params: Readonly<Record<string, string>>;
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

type Browser = NonNullable<
  ReturnType<BrowserCommandContext["context"]["browser"]>
>;

const tabControls = new WeakMap<
  Browser,
  ReturnType<Browser["newBrowserCDPSession"]>
>();

const controlTabs = async (
  context: Pick<BrowserCommandContext["context"], "browser">
) => {
  const browser = context.browser();

  if (!browser) {
    throw new Error("the browser cannot open tabs");
  }

  const control = tabControls.get(browser) ?? browser.newBrowserCDPSession();

  tabControls.set(browser, control);

  return await control;
};

/** Runs tests in Chromium. The commands let them use the test server, which needs Node.js, real tabs, which hide each other, and a dark screen. Playwright keeps its own pages always visible. */
export default defineConfig({
  test: {
    browser: {
      commands: {
        instructTab: async (
          { context },
          targetId: string,
          instruction: Instruction
        ) => {
          const tabs = await controlTabs(context);

          const { sessionId } = await tabs.send("Target.attachToTarget", {
            targetId,
          });

          await tabs.send("Target.sendMessageToTarget", {
            message: JSON.stringify({ id: 1, ...instruction }),
            sessionId,
          });
        },
        openTab: async ({ context }, url: string) => {
          const tabs = await controlTabs(context);

          const { targetId } = await tabs.send("Target.createTarget", { url });

          return targetId;
        },
        readTitle: async ({ context }, targetId: string) => {
          const tabs = await controlTabs(context);

          const { targetInfo } = await tabs.send("Target.getTargetInfo", {
            targetId,
          });

          return targetInfo.title;
        },
        showTab: async ({ context }, targetId: string) => {
          const tabs = await controlTabs(context);

          await tabs.send("Target.activateTarget", { targetId });
        },
        readContexts: (_, url: string) => serverAt(url).contexts,
        answerWith: (_, url: string, { status, step }: Answer) => {
          serverAt(url).answerWith(status, step);
        },
        closeTab: async ({ context }, targetId: string) => {
          const tabs = await controlTabs(context);

          await tabs.send("Target.closeTarget", { targetId });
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
        useTheme: async ({ page }, colorScheme: "dark" | "light") => {
          await page.emulateMedia({ colorScheme });
        },
        waitForEnd: async (_, stream: Stream) => {
          await open(stream).ended();
        },
      },
      enabled: true,
      headless: true,
      instances: [{ browser: "chromium" }],
      provider: playwright({ launchOptions: { channel: "chromium" } }),
      screenshotFailures: false,
    },
  },
});
