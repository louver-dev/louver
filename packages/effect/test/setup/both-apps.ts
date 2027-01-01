import { createLouver } from "@louver/js";
import * as Effect from "effect/Effect";

import { createMemory, startServer } from "./app.ts";
import { forJs } from "./js-app.ts";
import { createKeys } from "./sdk.ts";

const admin = { id: "17", role: "admin" } as const;

const startJs = Effect.gen(function* () {
  const { as, handler } = createLouver({
    database: forJs(createMemory().database),
  });

  const createKey = (kind: "client" | "server") =>
    Effect.promise(() => as(admin).createSdkKey({ kind, name: "Shop" }));

  return {
    handler: (request: Request) => Effect.promise(() => handler(request)),
    keys: {
      client: yield* createKey("client"),
      server: yield* createKey("server"),
    },
  };
});

const startEffect = Effect.gen(function* () {
  const { as, handler } = yield* startServer(createMemory().database);

  return { handler, keys: yield* createKeys(as(admin)) };
});

/** Starts the same app with `@louver/effect` and with `@louver/js`. Each has a database and SDK keys of its own. */
export const startBoth = Effect.all([startEffect, startJs], {
  concurrency: 1,
});
