import { cloudflare } from "@cloudflare/vite-plugin";
import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import { createLogger, createServer } from "vite-plus";

import { owner, password, settings, setupCodeIn } from "#test/setup/app.ts";
import { addExample } from "#test/setup/example.ts";

const port = 8931;
const origin = `http://localhost:${port}`;
const fromWorker = "stdout: ";
const dashboard = `${import.meta.dirname}/../../dashboard`;

const worker = cloudflare({
  config: () => ({
    worker: {
      assets: { runWorkerFirst: ["/"] },
      compatibilityDate: "2026-11-17",
      entrypoint: `${import.meta.dirname}/../src/index.ts`,
      env: {
        ...Record.map(
          { ...settings, APP_ENV: "development", APP_URL: origin },
          (value) => ({ type: "text", value }) as const
        ),
        LOUVER: {
          exportName: "Louver",
          type: "durable-object",
          worker: "louver",
        },
      },
      exports: { Louver: { storage: "sqlite", type: "durable-object" } },
      name: "louver",
    },
  }),
  inspectorPort: false,
  persistState: false,
  types: { generate: false },
  viteEnvironment: { name: "worker" },
});

NodeRuntime.runMain(
  Effect.gen(function* () {
    const setupCodes = yield* Queue.unbounded<Redacted.Redacted>();
    const logs = yield* Queue.unbounded<string>();
    const logger = createLogger();

    const server = yield* Effect.acquireRelease(
      Effect.promise(() =>
        createServer({
          configFile: `${dashboard}/vite.config.ts`,
          customLogger: {
            ...logger,
            info: (message, options) => {
              const setupCode = setupCodeIn(message);

              if (setupCode !== undefined) {
                Queue.offerUnsafe(setupCodes, Redacted.make(setupCode));
              } else if (Str.startsWith(fromWorker)(message)) {
                Queue.offerUnsafe(logs, Str.slice(fromWorker.length)(message));
              } else {
                logger.info(message, options);
              }
            },
          },
          plugins: [worker],
          root: dashboard,
          server: { port, strictPort: true },
        })
      ),
      (running) => Effect.promise(() => running.close())
    );

    yield* Effect.promise(() => server.listen());

    yield* addExample({ href: `${origin}/`, origin, setupCodes });

    yield* Queue.clear(logs);

    yield* Console.log(
      `Open ${origin} and sign in as ${owner.email} with "${Redacted.value(password)}".`
    );

    return yield* Queue.take(logs).pipe(
      Effect.flatMap(Console.log),
      Effect.forever
    );
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.merge(NodeHttpClient.layerUndici, NodeServices.layer))
  )
);
