import { expect } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpBody from "effect/http/HttpBody";
import * as HttpClient from "effect/http/HttpClient";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { createKey } from "#test/setup/sdk-key.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const startApp = Fn.flow(
  Effect.fn(function* (address: string, sdkKey: string) {
    const client = yield* HttpClient.HttpClient;

    const { stream } = yield* HttpClient.withScope(client).post(
      `${address}/louver/sdk/v1/rulesets`,
      {
        body: HttpBody.text('{ "user": { "plan": ["free", "pro"] } }'),
        headers: { authorization: `Bearer ${sdkKey}` },
      }
    );

    return yield* stream.pipe(
      Stream.decodeText,
      Stream.splitLines,
      Stream.filter(Str.startsWith("data:")),
      Stream.take(1),
      Stream.mkString
    );
  }),
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  Effect.runPromise
);

test.describe("the attributes that an app describes", () => {
  test("a user makes a rule without typing while an app starts, and the app gets it", async ({
    installation: { address },
    page,
    shop: _shop,
  }) => {
    const button = (name: string) =>
      page.getByRole("button", { exact: true, name });

    const pro = page.getByRole("checkbox", { exact: true, name: "pro" });

    await page.goto("/projects/kiosk/settings?view=sdk-keys&env=production");

    const sdkKey = await createKey(page);

    await page.goto("/projects/kiosk/flags/express-delivery?env=production");

    await button("Add rule").click();

    await page.getByLabel("Attribute", { exact: true }).click();

    await page.getByRole("option", { exact: true, name: "plan" }).click();

    await expect(pro).toHaveCount(0);

    expect(await startApp(address, sdkKey)).not.toContain('["pro"]');

    await pro.click();

    await page.getByRole("button", { name: /^Review/u }).click();

    await button("Save in Production").click();

    await expect(page.getByText("Saved in Production")).toBeVisible();

    expect(await startApp(address, sdkKey)).toContain('["pro"]');
  });
});
