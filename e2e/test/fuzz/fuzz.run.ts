import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import {
  openBrowser,
  settings,
  signIn,
  startApp,
} from "@louver/worker/test-app";
import { workBeside } from "@louver/worker/test-colleague";
import { addExample } from "@louver/worker/test-example";
import { chromium } from "@playwright/test";
import * as Config from "effect/Config";
import * as Console from "effect/Console";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Cookies from "effect/http/Cookies";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

const port = 8972;
const address = `http://localhost:${port}`;
const folder = import.meta.dirname;
const traces = `${folder}/../../node_modules/.bombadil`;

const pages = {
  assistants: "/assistants",
  "audit-log": "/projects/kiosk/audit-log",
  flag: "/projects/kiosk/flags/new-checkout",
  flags: "/projects/kiosk/flags",
  profile: "/profile",
  segment: "/projects/kiosk/segments/regular-customers",
  segments: "/projects/kiosk/segments",
  settings: "/projects/kiosk/settings",
  users: "/users",
};

const windows = {
  desktop: ["--width=1280", "--height=800"],
  phone: ["--width=390", "--height=844"],
};

const starts = Object.entries(pages).flatMap(([page, path]) =>
  Object.entries(windows).map(([window, size]) => ({
    name: `${page}-${window}`,
    path,
    size,
  }))
);

NodeRuntime.runMain(
  Effect.gen(function* () {
    const time = yield* Config.Duration("FUZZ_TIME").pipe(
      Config.withDefault(Duration.seconds(80))
    );

    const fs = yield* FileSystem.FileSystem;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

    yield* fs.remove(traces, { force: true, recursive: true });

    yield* fs.makeDirectory(traces, { recursive: true });

    const app = yield* startApp({ ...settings, APP_URL: address }, { port });

    yield* addExample(app);

    const browser = yield* openBrowser(app.href, app.origin);
    const { cookies } = yield* signIn(browser);

    yield* Effect.forkScoped(workBeside(browser));

    const failed = [];

    for (const { name, path, size } of starts) {
      const output = yield* spawner.string(
        ChildProcess.make(
          `${folder}/../../node_modules/.bin/bombadil`,
          [
            "browser",
            "fuzz",
            "--headless",
            ...size,
            `--cookie=${Cookies.toCookieHeader(cookies)}; Path=/`,
            `--time-limit-fuzz=${Duration.toSeconds(time)}s`,
            "--time-limit-run=40s",
            `--output-path=${traces}/${name}.bin`,
            `${address}${path}`,
            `${folder}/spec.ts`,
          ],
          {
            env: { CHROME: chromium.executablePath() },
            extendEnv: true,
            stderr: "inherit",
          }
        )
      );

      const [, ...reports] = output.split("Violated properties");
      const report = reports.at(-1);

      if (report === undefined) {
        yield* Console.log(`${name}: no problem`);
      } else {
        failed.push(name);

        yield* Console.log(`${name}: problems${report}`);
      }
    }

    yield* failed.length > 0
      ? Effect.fail(
          `Problems on ${failed.join(", ")}. The traces are in ${traces}.`
        )
      : Effect.void;
  }).pipe(
    Effect.scoped,
    Effect.provide([NodeServices.layer, NodeHttpClient.layerUndici])
  )
);
