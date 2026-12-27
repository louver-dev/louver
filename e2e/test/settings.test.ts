import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";

import { readTraces } from "./setup/history.ts";
import { shopTest as test } from "./setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const readRules = Fn.flow(
  Effect.fn(function* (address: string, sdkKey: string) {
    const client = yield* HttpClient.HttpClient;

    const { status } = yield* HttpClient.withScope(client).get(
      `${address}/louver/sdk/rulesets`,
      {
        headers: { authorization: `Bearer ${sdkKey}` },
      }
    );

    return status;
  }),
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  Effect.runPromise
);

const createKey = async (page: Page) => {
  await page.getByRole("button", { name: "New SDK key" }).click();

  await page.getByLabel("Name").fill("Checkout");

  await page.getByLabel("Name").press("Enter");

  return await page.getByLabel("SDK key", { exact: true }).inputValue();
};

const keyRow = (page: Page) => page.getByRole("row", { name: "Checkout" });

test.describe("the settings of a project", () => {
  test("a new environment gets a key for an app, until somebody deletes the key", async ({
    installation: { address },
    page,
    shop: _shop,
  }) => {
    await page.getByRole("button", { name: "New environment" }).click();

    await page.getByLabel("Name").fill("Preview");

    await page.getByLabel("Name").press("Enter");

    await page.getByRole("link", { name: "Go to the SDK keys" }).click();

    await expect(page).toHaveURL(/env=preview/u);

    const sdkKey = await createKey(page);

    await page.getByRole("button", { name: "Copy" }).click();

    await expect(
      page.getByRole("status").filter({ hasText: "Copied" })
    ).toHaveCount(1);

    expect(await readRules(address, sdkKey)).toBe(ok);

    await page.getByRole("button", { name: "Done" }).click();

    await page.getByRole("button", { name: "Delete: Checkout" }).click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(keyRow(page)).toBeHidden();

    expect(await readRules(address, sdkKey)).toBe(unauthorized);
  });

  test("nothing of a new key stays in the page", async ({
    page,
    shop: { openFlags },
  }) => {
    await page.goto("/projects/kiosk/settings?env=production&view=sdk-keys");

    const sdkKey = await createKey(page);

    await page.getByRole("button", { name: "Done" }).click();

    await expect(keyRow(page)).toBeVisible();

    await openFlags();

    await expect(page).toHaveURL(/\/flags/u);

    await page.goBack();

    await expect(keyRow(page)).toBeVisible();

    expect(await readTraces(page)).not.toContain(sdkKey);
  });

  test("a project that somebody else deletes takes the open dialog with it", async ({
    context,
    page,
    shop: _shop,
  }) => {
    await page.getByRole("button", { name: "Actions for Staging" }).click();

    await page.getByRole("menuitem", { name: "Rename" }).click();

    await page.getByRole("textbox", { name: "Name" }).fill("Rehearsal");

    await test.step("delete the project in another window", async () => {
      const other = await context.newPage();

      await other.goto("/projects/kiosk/settings?view=project");

      await other.getByRole("button", { name: "Delete project" }).click();

      await other.getByLabel("Enter kiosk to delete it").fill("kiosk");

      await other.keyboard.press("Enter");

      await expect(other).not.toHaveURL(/kiosk/u);
    });

    await page.getByRole("button", { name: "Save name" }).click();

    await expect(
      page.getByRole("heading", { name: "This page does not exist" })
    ).toBeFocused();
  });
});
