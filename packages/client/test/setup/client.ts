import { setTimeout as pause } from "node:timers/promises";

import { Flag, createClient } from "@louver/client";
import { onTestFinished, vi } from "vite-plus/test";

import { startServer } from "./server.ts";

export const color = Flag.string("color", { default: "grey" });

export const serving = (value: string) => ({ flags: { color: value } });

export const start = async (
  options: Partial<Parameters<typeof createClient>[0]> = {},
  status = 200
) => {
  const { stream, ...server } = await startServer();

  onTestFinished(server.stop);

  server.answerWith(status);

  vi.useFakeTimers({ toFake: ["Date", "clearTimeout", "setTimeout"] });

  onTestFinished(() => {
    vi.useRealTimers();
  });

  const { promise: firstError, resolve: onError } =
    Promise.withResolvers<Error>();

  const client = createClient({
    onError,
    sdkKey: "key",
    url: `${server.url}/`,
    ...options,
  });

  onTestFinished(() => {
    client.close();
  });

  return {
    client,
    firstError,
    server: {
      ...server,
      stream: async (index: number) => await vi.waitFor(() => stream(index)),
    },
  };
};

export const passSeconds = async (seconds: number) => {
  if (seconds > 0) {
    await vi.advanceTimersByTimeAsync(1000);

    await pause(5);

    await passSeconds(seconds - 1);
  }
};
