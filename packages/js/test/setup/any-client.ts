import { Flag, createClient } from "@louver/js";
import { onTestFinished, vi } from "vite-plus/test";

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
