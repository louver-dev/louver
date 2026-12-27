import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import { build, createServer } from "vite-plus";

import { owner, password, settings, startApp } from "./setup/app.ts";
import { addExample } from "./setup/example.ts";

const port = 8931;
const appPort = 8932;
const address = `http://localhost:${port}`;
const root = `${import.meta.dirname}/../../..`;

const isSource = (path: string) =>
  /(?:^|\/)(?:src\/|index\.html$)/u.test(path) &&
  !Str.includes("node_modules")(path);

const entryScript =
  /(?<start><script type=\\"module\\" crossorigin src=\\")[^"\\]+(?<end>\\" nonce=\\"[\w-]+\\"><\/script>)/u;

const buildWorker = Effect.promise(() =>
  build({
    logLevel: "error",
    plugins: [
      {
        enforce: "pre",
        name: "louver-reload",
        transform: {
          filter: { id: /dashboard\/src\/server\/client-files\.ts$/u },
          handler(code) {
            if (!entryScript.test(code)) {
              this.error("The page has no script that can load Vite.");
            }

            return Str.replace(
              entryScript,
              "$<start>/@vite/client$<end>$&"
            )(code);
          },
        },
      },
    ],
    root: `${root}/apps/worker`,
  })
);

NodeRuntime.runMain(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const data = yield* fs.makeTempDirectoryScoped();

    const start = startApp(
      { ...settings, APP_URL: address },
      { port: appPort, resourcePersistencePath: data }
    );

    yield* buildWorker;

    yield* start.pipe(Effect.flatMap(addExample), Effect.scoped);

    const changes = yield* Stream.mergeAll(
      Arr.map(["apps", "packages"], (folder) =>
        fs.watch(`${root}/${folder}`, { recursive: true })
      ),
      { concurrency: "unbounded" }
    ).pipe(
      Stream.filter(({ path }) => isSource(path)),
      Stream.debounce("100 millis"),
      Stream.toQueue({ capacity: 1, strategy: "sliding" })
    );

    const nextBuild = Queue.take(changes).pipe(
      Effect.andThen(buildWorker),
      Effect.tapCause(Fn.flow(Cause.pretty, Console.error)),
      Effect.sandbox,
      Effect.eventually
    );

    const front = yield* Effect.acquireRelease(
      Effect.promise(() =>
        createServer({
          appType: "custom",
          configFile: false,
          root: `${root}/apps/dashboard`,
          server: {
            port,
            proxy: { "^/(?!@)": `http://localhost:${appPort}` },
            strictPort: true,
          },
        })
      ),
      (server) => Effect.promise(() => server.close())
    );

    yield* Effect.promise(() => front.listen());

    yield* Console.log(
      `Open ${address} and sign in as ${owner.email} with "${Redacted.value(password)}".`
    );

    return yield* start.pipe(
      Effect.andThen(
        Effect.sync(() => {
          front.ws.send({ type: "full-reload" });
        })
      ),
      Effect.andThen(nextBuild),
      Effect.scoped,
      Effect.forever
    );
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.merge(NodeHttpClient.layerUndici, NodeServices.layer))
  )
);
