import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpStatus from "effect/http/HttpStatus";

import { enterNewName } from "./setup/environments.ts";
import { readTraces } from "./setup/history.ts";
import { slowDown, shopTest as test } from "./setup/shop.ts";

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

const createEnvironment = async (page: Page) => {
  await page.getByRole("button", { name: "New environment" }).click();

  await page.getByLabel("Name").fill("Preview");

  await page.getByLabel("Name").press("Enter");

  await page.getByRole("link", { name: "Go to the SDK keys" }).click();

  await expect(page).toHaveURL(/env=preview/u);
};

const createKey = async (page: Page) => {
  await page.getByRole("button", { name: "New SDK key" }).click();

  await page.getByLabel("Name").fill("Checkout");

  await page.getByLabel("Name").press("Enter");

  await page.getByRole("button", { name: "Copy" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Copied" })
  ).toHaveCount(1);

  const sdkKey = await page.getByLabel("SDK key", { exact: true }).inputValue();

  await page.getByRole("button", { name: "Done" }).click();

  return sdkKey;
};

const waitUntilOpen = async (page: Pick<Page, "getByRole">) => {
  await expect(page.getByRole("dialog")).toHaveCSS("opacity", "1");
};

test.describe("the settings of a project", () => {
  test("a new environment gets a key for an app, which leaves no trace and works until somebody deletes it", async ({
    installation: { address },
    page,
    shop: { openFlags },
  }) => {
    const row = page.getByRole("row", { name: "Checkout" });

    await createEnvironment(page);

    const sdkKey = await createKey(page);

    await row.waitFor();

    await openFlags();

    await page.waitForURL(/\/flags/u);

    await page.goBack();

    await expect(row).toBeVisible();

    expect(await readTraces(page)).not.toContain(sdkKey);

    expect(await readRules(address, sdkKey)).toBe(ok);

    await page.getByRole("button", { name: "Delete: Checkout" }).click();

    const question = page.getByRole("alertdialog");

    await question.getByRole("button", { name: "Delete" }).click();

    await question.waitFor({ state: "hidden" });

    await expect(row).toBeHidden();

    expect(await readRules(address, sdkKey)).toBe(unauthorized);
  });

  test("a dialog keeps what it shows until it is out of sight", async ({
    page,
    shop: _shop,
  }) => {
    const name = page.getByLabel("Name");
    const openForm = page.getByRole("button", { name: "New SDK key" });

    await page.goto("/projects/kiosk/settings?view=sdk-keys");

    await openForm.click();

    await name.fill("Checkout");

    await waitUntilOpen(page);

    await slowDown(page, "[role=dialog]");

    await name.press("Escape");

    await expect(
      page.getByRole("dialog", { includeHidden: true })
    ).toHaveAttribute("data-ending-style");

    await expect(name).toHaveValue("Checkout");

    await page.evaluate(() => {
      for (const animation of document.getAnimations()) {
        animation.finish();
      }
    });

    await expect(name).toBeHidden();

    await openForm.click();

    await expect(name).toHaveValue("");
  });

  test("the question before a project goes away keeps what it says until it is out of sight", async ({
    page,
    shop: _shop,
  }) => {
    const key = page.getByLabel("Enter kiosk");
    const what = page.getByText(/^It has .+ in .+\.$/u);

    await page.goto("/projects/kiosk/settings?view=project");

    await page.getByRole("button", { name: "Delete project" }).click();

    await expect(what).toBeVisible();

    await waitUntilOpen(page);

    await slowDown(page, "[role=dialog]");

    await key.press("Escape");

    await expect(
      page.getByRole("dialog", { includeHidden: true })
    ).toHaveAttribute("data-ending-style");

    await expect(what).toBeVisible();
  });

  test("a project that somebody else deletes takes the open dialog with it, and the page leads to the start", async ({
    context,
    page,
    shop: _shop,
  }) => {
    await enterNewName(page, { from: "Staging", to: "Rehearsal" });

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

    await page.getByRole("link", { name: "Go to the start page" }).click();

    await expect(
      page.getByRole("heading", { name: "Create your first project" })
    ).toBeFocused();
  });
});
