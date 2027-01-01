import { createClient } from "@louver/js";
import { describe, expect, it, onTestFinished } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";

import { serving } from "#test/setup/any-client.ts";
import { startServer } from "#test/setup/browser-server.ts";

const page = new URL("../setup/tab.xhtml", import.meta.url);

const start = async () => {
  const server = await startServer();

  onTestFinished(server.stop);

  let connections = 0;

  const open = async () => {
    const tab = await commands.openTab(
      `${page.href}?${new URLSearchParams({ louver: server.url }).toString()}`
    );

    onTestFinished(async () => {
      await commands.closeTab(tab);
    });

    const evaluate = async (expression: string) => {
      await commands.instructTab(tab, {
        method: "Runtime.evaluate",
        params: { expression },
      });
    };

    const expectTitle = async (title: string) => {
      await expect.poll(async () => await commands.readTitle(tab)).toBe(title);
    };

    return {
      expectTitle,
      freeze: async () => {
        await commands.instructTab(tab, {
          method: "Page.setWebLifecycleState",
          params: { state: "frozen" },
        });
      },
      reportHiddenAgain: async () => {
        await evaluate(
          `dispatchEvent(new Event("visibilitychange")); document.title = "hidden again"`
        );
      },
      show: async () => {
        await commands.showTab(tab);

        await evaluate(`{
          const report = () => {
            if (!document.hidden) {
              removeEventListener("visibilitychange", report);
              document.title = "visible";
            }
          };

          addEventListener("visibilitychange", report);
          report();
        }`);

        await expectTitle("visible");
      },
      moveClockTo: async (time: number) => {
        await evaluate(`moveClockTo(${time})`);

        await expectTitle(`clock at ${time}`);
      },
      stopClock: async () => {
        await evaluate(`{
          const clearRealTimeout = clearTimeout;
          const start = Date.now();
          const timers = new Map();
          let now = 0;
          let last = 0;

          Date.now = () => start + now;
          setTimeout = (run, time = 0) => {
            last -= 1;
            timers.set(last, { end: now + time, run });
            return last;
          };
          clearTimeout = (timer) => {
            timers.delete(timer);
            clearRealTimeout(timer);
          };
          moveClockTo = (time) => {
            now = time;
            for (const [timer, { end, run }] of timers) {
              if (end <= now) {
                timers.delete(timer);
                run();
              }
            }
            document.title = "clock at " + now;
          };
          moveClockTo(0);
        }`);

        await expectTitle("clock at 0");
      },
    };
  };

  const nextStream = async () => {
    const stream = await server.stream(connections);

    connections += 1;

    return stream;
  };

  const sendToNext = async (title: string) => {
    const stream = await nextStream();

    await stream.send(serving(title));

    return stream;
  };

  const openWithFlags = async () => {
    const tab = await open();

    const stream = await sendToNext("red");

    await tab.expectTitle("red");

    return { ...tab, stream };
  };

  const openDisconnected = async () => {
    const tab = await openWithFlags();

    await openWithFlags();

    await tab.stream.ended();

    return tab;
  };

  return {
    nextStream,
    open,
    openDisconnected,
    openWithFlags,
    sendToNext,
    server,
  };
};

describe(createClient, () => {
  it("disconnects in a hidden tab, and gets the missed changes when a person returns", async () => {
    const { openDisconnected, sendToNext } = await start();

    const first = await openDisconnected();

    await first.show();

    await sendToNext("blue");

    await expect(first.expectTitle("blue")).resolves.toBeUndefined();
  });

  it("reports no error in a hidden tab, and does not connect again there", async () => {
    const { openWithFlags, server } = await start();

    const first = await openWithFlags();

    const second = await openWithFlags();

    await first.stream.ended();

    await openWithFlags();

    await second.stream.ended();

    await first.expectTitle("red");

    await expect(server.contexts()).resolves.toHaveLength(3);
  });

  it("connects again when a person returns right after the browser reported the disconnected tab as hidden again, as WebKit does on a busy page", async () => {
    const { openDisconnected, sendToNext } = await start();

    const first = await openDisconnected();

    await first.reportHiddenAgain();

    await first.expectTitle("hidden again");

    await first.show();

    await sendToNext("blue");

    await expect(first.expectTitle("blue")).resolves.toBeUndefined();
  });

  it("stays connected when a person looks at another tab only for a moment", async () => {
    const { nextStream, open, server } = await start();

    const first = await open();

    const { send } = await nextStream();

    const second = await open();

    const streamOfSecond = await nextStream();

    await first.show();

    await send(serving("red"));

    await first.expectTitle("red");

    await first.stopClock();

    await second.show();

    await streamOfSecond.send(serving("red"));

    await second.expectTitle("red");

    await first.moveClockTo(1500);

    await first.show();

    await first.moveClockTo(3000);

    await send(serving("blue"));

    await first.expectTitle("blue");

    await expect(server.contexts()).resolves.toHaveLength(2);
  });

  it("disconnects in a tab that is hidden before its flags arrive, but only then", async () => {
    const { nextStream, open, openWithFlags } = await start();

    const waiting = await open();

    const { ended, send } = await nextStream();

    const second = await openWithFlags();

    await openWithFlags();

    await second.stream.ended();

    await send(serving("red"));

    await waiting.expectTitle("red");

    await expect(ended()).resolves.toBeUndefined();
  });

  it("connects again when a person returns after the browser froze the tab, because the old connection can be dead", async () => {
    const { nextStream, open, openWithFlags } = await start();

    const first = await openWithFlags();

    const second = await open();

    await first.freeze();

    const { ended, send } = await nextStream();

    await send(serving("red"));

    await second.expectTitle("red");

    await openWithFlags();

    await ended();

    await first.show();

    const next = await nextStream();

    await next.send(serving("blue"));

    await expect(first.expectTitle("blue")).resolves.toBeUndefined();
  });

  it("stays closed when a person returns", async () => {
    const { openWithFlags, server } = await start();

    const first = await openWithFlags();

    await first.stream.send(serving("closed"));

    await first.stream.ended();

    await openWithFlags();

    await first.show();

    await openWithFlags();

    await expect(server.contexts()).resolves.toHaveLength(3);
  });
});
