import { owner } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { ConsoleMessage, Page, Route } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Str from "effect/String";

import { shopTest as test } from "./setup/shop.ts";

const notFound = HttpStatus.fromLiteral("NotFound");
const serverError = HttpStatus.fromLiteral("InternalServerError");
const live = "**/louver/live/";
const scripts = "**/assets/*.js";
const allFlags = "25 flags";
const untilLateNotice = 12_000;

const isCrash = (message: ConsoleMessage) =>
  Str.includes("/FlagsPage[/projects/kiosk/flags#0] failed")(message.text());

const missingPage = (page: Pick<Page, "getByRole">) =>
  page.getByRole("heading", { name: "This page does not exist" });

test.describe("the states of a page", () => {
  test("an address that does not exist says so", async ({
    page,
    shop: _shop,
  }) => {
    const response = await page.goto("/nowhere");

    expect(response?.status()).toBe(notFound);

    await expect(missingPage(page)).toBeVisible();
  });

  test("a user finds the way back from a project that does not exist", async ({
    page,
    shop: _shop,
  }) => {
    const response = await page.goto("/projects/unknown/flags");

    expect(response?.status()).toBe(notFound);

    await expect(missingPage(page)).toBeVisible();

    await expect(page.getByRole("button", { name: owner.name })).toBeVisible();

    await page.getByRole("link", { name: "Go to the start page" }).click();

    await expect(page.getByText(allFlags)).toBeVisible();
  });

  test("a user tries again with the keyboard until the server is back", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    await page.context().setOffline(true);

    await openFlags();

    await expect(problem).toBeVisible();

    await retry.focus();

    await page.keyboard.press("Enter");

    await expect(
      page.getByText(/^The attempt at .+ did not work/u)
    ).toBeVisible();

    await expect(retry).toBeFocused();

    await page.context().setOffline(false);

    await page.keyboard.press("Enter");

    await expect(page.getByText(allFlags)).toBeVisible();

    await expect(problem).toBeHidden();
  });

  test("a user reads that the data is late, and then gets it", async ({
    page,
    shop: { openFlags },
  }) => {
    const call = Promise.withResolvers<Route>();

    await page.route(live, call.resolve, { times: 1 });

    await openFlags();

    await expect(
      page.getByText("This takes longer than usual.").filter({ visible: true })
    ).toHaveCount(1, { timeout: untilLateNotice });

    const route = await call.promise;

    await route.continue();

    await expect(page.getByText(allFlags)).toBeVisible();
  });

  test("the search opens again after it loaded what was missing", async ({
    page,
    shop: _shop,
  }) => {
    const search = page.getByRole("combobox", { name: "Go to a flag" });
    const list = page.getByRole("listbox", { name: "Go to a flag" });

    await page.route(live, async (route) => {
      await route.fulfill({ status: serverError });
    });

    await search.click();

    await expect(
      page.getByText("Something went wrong. It is not your fault.")
    ).toBeVisible();

    await page.unroute(live);

    const call = Promise.withResolvers<Route>();

    await page.route(live, call.resolve);

    await search.press("ControlOrMeta+k");

    await expect(list).toHaveCount(0);

    const route = await call.promise;

    await route.continue();

    await expect(list.getByRole("option")).not.toHaveCount(0);
  });

  test.describe("after an error of the browser app", () => {
    test.use({ logsErrors: true });

    test("a page keeps the navigation, and starts again", async ({
      page,
      shop: { damage, openFlags, problem, repair, retry },
    }) => {
      const crash = page.waitForEvent("console", isCrash);

      await damage();

      await openFlags();

      await crash;

      await expect(problem).toBeVisible();

      await expect(
        page
          .getByRole("paragraph")
          .filter({ hasText: "Something went wrong. It is not your fault." })
      ).toBeVisible();

      await expect(
        page.getByRole("link", { exact: true, name: "Segments" })
      ).toBeVisible();

      await repair();

      await retry.click();

      await expect(page.getByText(allFlags)).toBeVisible();
    });

    test("a user reloads the page that did not start", async ({
      page,
      shop: { problem },
    }) => {
      await page.route(scripts, async (route) => {
        await route.fulfill({ status: notFound });
      });

      await page.reload();

      await expect(problem).toBeFocused();

      await page.unroute(scripts);

      await page.getByRole("link", { name: "Reload page" }).click();

      await expect(
        page.getByRole("heading", { name: "Settings" })
      ).toBeVisible();
    });
  });

  test("a page that stops says so in the language that the user has just chosen", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/profile");

    await page.getByRole("button", { exact: true, name: "Deutsch" }).click();

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();

    await page.evaluate(() => {
      dispatchEvent(new Event("louver:broken"));
    });

    await expect(
      page.getByRole("heading", { name: "Diese Seite lädt gerade nicht" })
    ).toBeFocused();
  });
});
