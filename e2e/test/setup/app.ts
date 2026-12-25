import {
  openBrowser,
  settings,
  signIn,
  startApp,
} from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import { addExample } from "@louver/worker/test-example";
import { test as base, expect } from "@playwright/test";
import type { BrowserContext } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

const firstPort = 8940;

export interface Installation {
  /** Creates the first user, `owner` of the worker, and the project of the shop Kiosk with its flags. */
  readonly addShop: () => Promise<void>;
  readonly address: string;
  /** Lets the owner make the user with this email an editor of every project. */
  readonly makeEditor: (email: string) => Promise<void>;
  /** The code from the log that creates the first user. */
  readonly setupCode: string;
}

export interface Assistant {
  /** Calls Louver with `token` and returns the status of the response. */
  readonly call: (token: Redacted.Redacted | string) => Promise<number>;
  /** The addresses to which the browser goes after the answer of the user. */
  readonly callback: string;
  /** Gets an access token for the code in the address after the consent. */
  readonly receiveToken: (landing: string) => Promise<Redacted.Redacted>;
  /** The address that asks a user for access. */
  readonly signIn: string;
}

/** A test with a new installation of its own at the base URL. It fails if any page that it opens logs a warning or an error, except with `logsErrors`. With `assistant`, it has an assistant that the user can connect. */
export const test = base.extend<{
  readonly assistant: Assistant;
  readonly installation: Installation;
  readonly logsErrors: boolean;
}>({
  assistant: async ({ installation, page }, use) => {
    const assistant = await openAssistant(installation.address).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.runPromise
    );

    const callback = `${assistant.callback}*`;

    await page.route(callback, async (route) => {
      await route.fulfill({ body: "Back in the assistant" });
    });

    await use({
      callback,
      call: Fn.flow(assistant.call, Effect.runPromise),
      receiveToken: Fn.flow(assistant.receiveToken, Effect.runPromise),
      signIn: assistant.signIn,
    });
  },
  baseURL: async ({ installation }, use) => {
    await use(installation.address);
  },
  installation: async ({ playwright }, use, { parallelIndex }) => {
    const port = firstPort + parallelIndex;
    const address = `http://localhost:${port}`;

    await Effect.gen(function* () {
      const app = yield* startApp({ ...settings, APP_URL: address }, { port });

      yield* Effect.promise(async () => {
        const client = await playwright.request.newContext();

        await client.get(`${address}/health`);
      });

      const setupCode = yield* Queue.take(app.setupCodes);

      const addShop = Queue.offer(app.setupCodes, setupCode).pipe(
        Effect.andThen(addExample(app)),
        Effect.scoped,
        Effect.provide(FetchHttpClient.layer)
      );

      const makeEditor = Effect.fnUntraced(
        function* (email: string) {
          const browser = yield* openBrowser(app.href, app.origin);

          yield* signIn(browser);

          const projects = yield* browser.rpc("projects.list", undefined);
          const users = yield* browser.rpc("users.list", undefined);

          const { id: userId } = yield* Effect.fromOption(
            Arr.findFirst(users, (user) => user.email === email)
          );

          for (const { id: projectId } of projects) {
            yield* browser.rpc("members.set", {
              projectId,
              userId,
              role: "editor",
            });
          }
        },
        Effect.scoped,
        Effect.provide(FetchHttpClient.layer)
      );

      yield* Effect.promise(async () => {
        await use({
          address,
          addShop: async () => {
            await Effect.runPromise(addShop);
          },
          makeEditor: Fn.flow(makeEditor, Effect.runPromise),
          setupCode: Redacted.value(setupCode),
        });
      });
    }).pipe(Effect.scoped, Effect.runPromise);
  },
  logsErrors: [false, { option: true }],
  page: async ({ browser, context, logsErrors, page }, use) => {
    const problems: string[] = [];

    const watch = (opened: Pick<BrowserContext, "on">) => {
      opened.on("weberror", (problem) => {
        problems.push(problem.error().message);
      });

      opened.on("console", (message) => {
        const text = message.text();
        const isProblem = ["error", "warning"].includes(message.type());

        const isFromTest = Str.includes("debugger eval code")(text);

        const isMissingFile =
          /(?:^Failed to load resource|"Loading failed for the module)/u.test(
            text
          );

        if (isProblem && !isFromTest && !isMissingFile) {
          problems.push(text);
        }
      });
    };

    watch(context);

    browser.on("context", watch);

    await use(page);

    browser.off("context", watch);

    expect(logsErrors || problems).toStrictEqual(logsErrors || []);
  },
});
