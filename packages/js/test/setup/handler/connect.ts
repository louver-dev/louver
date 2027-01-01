import type { Louver } from "@louver/js";
import { createLouver } from "@louver/js";
import { onTestFinished } from "vite-plus/test";

/** Reads the flags of a server, until the test ends. `user` describes the users. `firstError` is the text of the first error, and `errors` has all of them. */
export const connect = (
  url: string,
  sdkKey: string,
  user?: Readonly<Record<string, "number" | "text">>
) => {
  const { promise: firstError, resolve } = Promise.withResolvers<string>();
  const errors: string[] = [];

  const louver = createLouver({
    onError: ({ message }) => {
      errors.push(message);

      resolve(message);
    },
    sdkKey,
    url,
    user,
  });

  onTestFinished(louver.close);

  return { errors, firstError, louver };
};

/** Passes each request on, and keeps its path. */
export const recordRequests = ({ handler }: Pick<Louver, "handler">) => {
  const paths: string[] = [];

  return {
    paths,
    handler: async (request: Request) => {
      paths.push(new URL(request.url).pathname);

      return await handler(request);
    },
  };
};
