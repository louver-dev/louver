import { settings, startApp } from "@louver/worker/test-app";
import { openAssistant } from "@louver/worker/test-assistant";
import { addExample } from "@louver/worker/test-example";
import { test as base, expect } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Queue from "effect/Queue";
import * as Random from "effect/Random";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

const firstEphemeralPort = 32_768;

const startAtFreePort = Effect.gen(function* () {
  const port = yield* Random.nextIntBetween(20_000, firstEphemeralPort, {
    halfOpen: true,
  });

  const address = `http://localhost:${port}`;
  const app = yield* startApp({ ...settings, APP_URL: address }, { port });

  return { address, app };
}).pipe(
  Effect.catchDefect(Effect.fail),
  Effect.retry({ times: 3 }),
  Effect.orDie
);

export interface Installation {
  /** Creates the first user, `owner` of the worker, and the project of the shop Kiosk with its flags, as `addExample` does. */
  readonly addShop: (more?: Parameters<typeof addExample>[1]) => Promise<void>;
  readonly address: string;
  /** Waits for the line of the log with this text. */
  readonly logLineWith: (text: string) => Promise<string>;
  /** The code from the log that creates the first user. */
  readonly setupCode: string;
}

export interface Assistant {
  /** Calls Louver with `token` and returns the status of the response. */
  readonly call: (token: Redacted.Redacted | string) => Promise<number>;
  /** Creates a flag with `token`, and returns whether that was allowed. */
  readonly createFlag: (
    token: Redacted.Redacted | string,
    flag: { readonly key: string; readonly project: string }
  ) => Promise<boolean>;
  /** The addresses to which the browser goes after the answer of the user. */
  readonly callback: string;
  /** Gets an access token for the code in the address after the consent. */
  readonly receiveToken: (landing: string) => Promise<Redacted.Redacted>;
  /** The address that asks a user for access. */
  readonly signIn: string;
}

/** A test with a new installation of its own at the base URL. It fails if any page that it opens logs a warning or an error, except with `logsErrors`. With `assistant`, it has an assistant that the user can connect. The `visitor` is a page in another browser, where nobody is signed in. */
export const test = base.extend<{
  readonly assistant: Assistant;
  readonly installation: Installation;
  readonly logsErrors: boolean;
  readonly visitor: Page;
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
      createFlag: Fn.flow(assistant.createFlag, Effect.runPromise),
      receiveToken: Fn.flow(assistant.receiveToken, Effect.runPromise),
      signIn: assistant.signIn,
    });
  },
  baseURL: async ({ installation }, use) => {
    await use(installation.address);
  },
  installation: async ({ playwright }, use) => {
    await Effect.gen(function* () {
      const { address, app } = yield* startAtFreePort;

      yield* Effect.promise(async () => {
        const client = await playwright.request.newContext();

        await client.get(`${address}/health`);
      });

      const setupCode = yield* Queue.take(app.setupCodes);

      const context = yield* Effect.context();
      const run = Effect.runPromiseWith(context);

      const addShop = (more?: Parameters<typeof addExample>[1]) =>
        Queue.offer(app.setupCodes, setupCode).pipe(
          Effect.andThen(addExample(app, more)),
          Effect.scoped,
          Effect.provide(FetchHttpClient.layer)
        );

      const lineWith = (text: string) =>
        Queue.take(app.logs).pipe(Effect.repeat({ until: Str.includes(text) }));

      yield* Effect.promise(async () => {
        await use({
          address,
          addShop: async (more) => {
            await run(addShop(more));
          },
          logLineWith: (text) => run(lineWith(text)),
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

        const isSlowPreload =
          /^(?:\[JavaScript Warning: "The resource at .+\.woff2” preloaded with link preload was|The resource .+ was preloaded using link preload but) not used within a few seconds.+(?:Make sure all attributes|wasn't preloaded for nothing)/u.test(
            text
          );

        const isCancelledFont =
          /^\[JavaScript Error: "downloadable font: download failed .+ status=2152398850 source: /u.test(
            text
          );

        const isHarmless = [
          isFromTest,
          isMissingFile,
          isSlowPreload,
          isCancelledFont,
        ].includes(true);

        if (isProblem && !isHarmless) {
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
  visitor: async ({ browser, page: _page }, use) => {
    const context = await browser.newContext();

    await use(await context.newPage());

    await context.close();
  },
});
