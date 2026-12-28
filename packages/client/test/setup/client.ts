import type { createClient } from "@louver/client";
import { onTestFinished, vi } from "vite-plus/test";

import { startClient } from "./any-client.ts";
import { startServer } from "./server.ts";

export const start = async (
  options: Partial<Parameters<typeof createClient>[0]> = {},
  status = 200
) => {
  const { stream, ...server } = await startServer();

  onTestFinished(server.stop);

  server.answerWith(status);

  const { promise: firstError, resolve: onError } =
    Promise.withResolvers<Error>();

  const client = startClient(server.url, { onError, ...options });

  return {
    client,
    firstError,
    server: {
      ...server,
      stream: async (index: number) => await vi.waitFor(() => stream(index)),
    },
  };
};
