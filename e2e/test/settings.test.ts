import { expect } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";

import { readHistory } from "./setup/history.ts";
import { shopTest as test } from "./setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const readRules = Fn.flow(
  Effect.fn(function* (address: string, sdkKey: string) {
    const client = yield* HttpClient.HttpClient;

    const { status } = yield* HttpClient.withScope(client).get(
      `${address}/louver/sdk/rulesets`,
      { headers: { authorization: `Bearer ${sdkKey}` } }
    );

    return status;
  }),
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  Effect.runPromise
);

test("a new environment gets a key for an app, until somebody deletes the key", async ({
  installation,
  page,
  shop,
}) => {
  await test.step("create the environment", async () => {
    await page.getByRole("button", { name: "New environment" }).click();

    await page.getByLabel("Name").fill("Preview");

    await page.getByLabel("Name").press("Enter");

    await page.getByRole("link", { name: "Go to the SDK keys" }).click();

    await expect(page).toHaveURL(/env=preview/u);
  });

  const sdkKey = await test.step("create the key", async () => {
    await page.getByRole("button", { name: "New SDK key" }).click();

    await page.getByLabel("Name").fill("Checkout");

    await page.getByLabel("Name").press("Enter");

    await page.getByRole("button", { name: "Copy" }).click();

    await expect(
      page.getByRole("status").filter({ hasText: "Copied" })
    ).toHaveCount(1);

    return await page.getByLabel("SDK key", { exact: true }).inputValue();
  });

  expect(await readRules(installation.address, sdkKey)).toBe(ok);

  await test.step("leave nothing of the key in the page", async () => {
    await page.getByRole("button", { name: "Done" }).click();

    await expect(page.getByRole("row", { name: "Checkout" })).toBeVisible();

    await shop.openFlags();

    await expect(page).toHaveURL(/\/flags/u);

    await page.goBack();

    await expect(page.getByRole("row", { name: "Checkout" })).toBeVisible();

    expect(await page.content()).not.toContain(sdkKey);

    expect(await readHistory(page)).not.toContain(sdkKey);
  });

  await test.step("delete the key", async () => {
    await page.getByRole("button", { name: "Delete: Checkout" }).click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByRole("row", { name: "Checkout" })).toBeHidden();
  });

  expect(await readRules(installation.address, sdkKey)).toBe(unauthorized);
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
