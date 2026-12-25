import { settings, startApp } from "@louver/worker/test-app";
import { test as base, expect } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

const firstPort = 8940;

export interface Installation {
  readonly address: string;
  /** The code from the log that creates the first user. */
  readonly setupCode: string;
}

/** A test with a new installation of its own at the base URL. It fails if the browser logs a warning or an error. */
export const test = base.extend<{ readonly installation: Installation }>({
  baseURL: async ({ installation }, use) => {
    await use(installation.address);
  },
  installation: async ({ playwright }, use, { parallelIndex }) => {
    const port = firstPort + parallelIndex;
    const address = `https://localhost:${port}`;

    await Effect.gen(function* () {
      const { setupCodes } = yield* startApp(
        { ...settings, APP_URL: address },
        { https: true, port }
      );

      yield* Effect.promise(async () => {
        const client = await playwright.request.newContext({
          ignoreHTTPSErrors: true,
        });

        await client.get(`${address}/health`);
      });

      const setupCode = yield* Queue.take(setupCodes);

      yield* Effect.promise(async () => {
        await use({ address, setupCode: Redacted.value(setupCode) });
      });
    }).pipe(Effect.scoped, Effect.runPromise);
  },
  page: async ({ page }, use) => {
    const problems: string[] = [];

    page.on("pageerror", (error) => {
      problems.push(error.message);
    });

    page.on("console", (message) => {
      const text = message.text();
      const isProblem = ["error", "warning"].includes(message.type());

      if (isProblem && !Str.startsWith("Failed to load resource")(text)) {
        problems.push(text);
      }
    });

    await use(page);

    expect(problems).toStrictEqual([]);
  },
});
