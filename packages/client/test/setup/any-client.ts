import { Flag, createClient } from "@louver/client";
import { onTestFinished, vi } from "vite-plus/test";

const { setTimeout: startRealTimer } = globalThis;

export const color = Flag.string("color", { default: "grey" });

export const serving = (value: string) => ({ flags: { color: value } });

/** Connects a client to a test server, with fake timers. */
export const startClient = (
  url: string,
  options: Partial<Parameters<typeof createClient>[0]>
) => {
  vi.useFakeTimers({ toFake: ["Date", "clearTimeout", "setTimeout"] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const client = createClient({ sdkKey: "key", url: `${url}/`, ...options });

  onTestFinished(() => {
    client.close();
  });

  return client;
};

export const passSeconds = async (seconds: number) => {
  if (seconds > 0) {
    await vi.advanceTimersByTimeAsync(1000);

    const { promise, resolve } = Promise.withResolvers<undefined>();

    startRealTimer(resolve, 5);

    await promise;

    await passSeconds(seconds - 1);
  }
};
