import { createClient } from "@louver/js";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { color, serving, startClient } from "#test/setup/any-client.ts";
import { startServer } from "#test/setup/browser-server.ts";

const longestPause = 30_000;
const shortestPause = 500;

const removedListener = [
  "online",
  expect.any(Function),
  { signal: { aborted: true } },
];

const goOnline = () => {
  globalThis.dispatchEvent(new Event("online"));
};

const startOffline = async (clients = 1) => {
  const request = vi.spyOn(globalThis, "fetch");
  const listen = vi.spyOn(globalThis, "addEventListener");

  onTestFinished(() => {
    request.mockRestore();

    listen.mockRestore();
  });

  let failures = 0;
  let whenFailed = Promise.withResolvers<undefined>();
  let retryAt = 0;

  const latestWait = () => Math.trunc(Number(timer.mock.lastCall?.[1]));

  const onError = () => {
    failures += 1;

    retryAt = Date.now() + latestWait();

    if (failures % clients === 0) {
      whenFailed.resolve(undefined);

      whenFailed = Promise.withResolvers();
    }
  };

  const server = await startServer();

  onTestFinished(server.stop);

  await server.answerWith(503, 1);

  const client = startClient(server.url, { onError });

  const timer = vi.spyOn(globalThis, "setTimeout");

  onTestFinished(() => {
    timer.mockRestore();
  });

  const others = Array.from({ length: clients - 1 }, () =>
    createClient({ onError, sdkKey: "key", url: server.url })
  );

  onTestFinished(() => {
    for (const { close } of others) {
      close();
    }
  });

  const failure = async () => {
    await whenFailed.promise;
  };

  const failMore = async (times: number, pause: number) => {
    if (times > 0) {
      const failed = failure();

      await vi.advanceTimersByTimeAsync(pause);

      await failed;

      await failMore(times - 1, pause * 2);
    }
  };

  const finishRequests = async (): Promise<void> => {
    const { promise: nextTask, resolve } = Promise.withResolvers<undefined>();

    void scheduler.postTask(() => {
      resolve(undefined);
    });

    await nextTask;

    if (request.mock.settledResults.some(({ type }) => type === "incomplete")) {
      await finishRequests();
    }
  };

  const passSeconds = async (seconds: number): Promise<void> => {
    if (seconds > 0) {
      await vi.advanceTimersByTimeAsync(1000);

      await finishRequests();

      await passSeconds(seconds - 1);
    }
  };

  const flap = async (times: number) => {
    if (times > 0) {
      goOnline();

      await passSeconds(3);

      expect(failures).toBe(request.mock.calls.length);

      await flap(times - 1);
    }
  };

  const listeners = () =>
    listen.mock.calls.filter(([type]) => type === "online");

  return {
    client,
    failure,
    flap,
    latestWait,
    listeners,
    passSeconds,
    request,
    server,
    timer,
    expectFlags: async (stream: number) => {
      const { send } = await server.stream(stream);

      await send(serving("red"));

      await expect.poll(() => client.get(color)).toBe("red");
    },
    goOnlineWithKeptListeners: async () => {
      const runtime = new EventTarget();

      for (const [type, listener] of listeners()) {
        runtime.addEventListener(type, listener);
      }

      runtime.dispatchEvent(new Event("online"));

      const timers = vi.getTimerCount();

      await vi.advanceTimersByTimeAsync(longestPause);

      return { requests: request.mock.calls.length, timers };
    },
    refuseKey: async () => {
      await server.answerWith(401);

      const refused = failure();

      await vi.advanceTimersByTimeAsync(longestPause);

      await refused;
    },
    retryAt: () => retryAt,
    reachLongPause: async () => {
      await failMore(6, shortestPause);
    },
  };
};

describe(createClient, () => {
  it("connects again once, within a second, when the browser is online again", async () => {
    const {
      expectFlags,
      failure,
      passSeconds,
      reachLongPause,
      request,
      server,
    } = await startOffline();

    await failure();

    await reachLongPause();

    await server.answerWith(200);

    goOnline();

    goOnline();

    await vi.advanceTimersByTimeAsync(1000);

    expect(request).toHaveBeenCalledTimes(8);

    await expectFlags(0);

    await passSeconds(30);

    expect(request).toHaveBeenCalledTimes(8);
  });

  it("does not postpone a retry that is almost due when the browser is online again", async () => {
    const { expectFlags, failure, reachLongPause, request, retryAt, server } =
      await startOffline();

    await failure();

    await reachLongPause();

    await vi.advanceTimersByTimeAsync(retryAt() - Date.now() - 1);

    await server.answerWith(200);

    goOnline();

    const requestsBefore = request.mock.calls.length;

    await vi.advanceTimersByTimeAsync(1);

    expect(request).toHaveBeenCalledTimes(requestsBefore + 1);

    await expectFlags(0);
  });

  it("starts with short pauses again when the browser is online before Louver answers", async () => {
    const {
      expectFlags,
      failure,
      latestWait,
      reachLongPause,
      request,
      server,
    } = await startOffline();

    await failure();

    await reachLongPause();

    const failed = failure();

    goOnline();

    await vi.advanceTimersByTimeAsync(latestWait());

    await failed;

    await server.answerWith(200);

    await vi.advanceTimersByTimeAsync(shortestPause);

    expect(request).toHaveBeenCalledTimes(9);

    await expectFlags(0);
  });

  it("starts with short pauses again when the browser is online during a request that fails", async () => {
    const { expectFlags, failure, reachLongPause, request, server } =
      await startOffline();

    await failure();

    await reachLongPause();

    await server.answerWith(200);

    await vi.advanceTimersByTimeAsync(longestPause);

    const { end } = await server.stream(0);

    goOnline();

    const failed = failure();

    await end();

    await failed;

    await vi.advanceTimersByTimeAsync(shortestPause);

    expect(request).toHaveBeenCalledTimes(9);

    await expectFlags(1);
  });

  it("returns to long pauses when the browser is often online again but Louver never answers", async () => {
    const { flap, request } = await startOffline();

    await flap(80);

    const requestsBefore = request.mock.calls.length;

    await flap(20);

    expect(requestsBefore).toBeGreaterThan(10);
    expect(request.mock.calls.length - requestsBefore).toBeLessThan(6);
  });

  it("waits for a random time, so that not all browsers connect at the same moment", async () => {
    const { failure, reachLongPause, timer } = await startOffline(5);

    await failure();

    await reachLongPause();

    timer.mockClear();

    goOnline();

    const waits = timer.mock.calls.map(([, wait]) => wait);

    expect(waits).toHaveLength(5);
    expect(new Set(waits).size).toBeGreaterThan(1);
  });

  it("is quick again in the next outage after it got flags", async () => {
    const { client, failure, flap, reachLongPause, request, server } =
      await startOffline();

    await flap(80);

    await server.answerWith(200);

    await vi.advanceTimersByTimeAsync(longestPause);

    const { end, send } = await server.stream(0);

    await send(serving("red"));

    await expect.poll(() => client.get(color)).toBe("red");

    await server.answerWith(503, 1);

    const failed = failure();

    await end();

    await failed;

    await reachLongPause();

    await server.answerWith(200);

    const requestsBefore = request.mock.calls.length;

    goOnline();

    await vi.advanceTimersByTimeAsync(1000);

    expect(request).toHaveBeenCalledTimes(requestsBefore + 1);
  });

  it("opens no second connection when the browser is online again while Louver prepares the flags", async () => {
    const { failure, listeners, passSeconds, reachLongPause, request, server } =
      await startOffline();

    await failure();

    await reachLongPause();

    await server.answerWith(200);

    await vi.advanceTimersByTimeAsync(longestPause);

    await server.stream(0);

    goOnline();

    await passSeconds(5);

    expect(listeners()).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(8);
  });

  it("does nothing after it was closed, even in a runtime that keeps the listener", async () => {
    const {
      client,
      failure,
      goOnlineWithKeptListeners,
      listeners,
      reachLongPause,
    } = await startOffline();

    await failure();

    await reachLongPause();

    client.close();

    expect(listeners()).toMatchObject([removedListener]);

    await expect(goOnlineWithKeptListeners()).resolves.toStrictEqual({
      requests: 7,
      timers: 0,
    });
  });

  it("does nothing after Louver refused the key, even in a runtime that keeps the listener", async () => {
    const {
      failure,
      goOnlineWithKeptListeners,
      listeners,
      reachLongPause,
      refuseKey,
    } = await startOffline();

    await failure();

    await reachLongPause();

    await refuseKey();

    expect(listeners()).toMatchObject([removedListener]);

    await expect(goOnlineWithKeptListeners()).resolves.toStrictEqual({
      requests: 8,
      timers: 0,
    });
  });
});
