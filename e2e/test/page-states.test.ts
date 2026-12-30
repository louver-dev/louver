import { expect } from "@playwright/test";
import type { ConsoleMessage, Route } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Str from "effect/String";

import { callOf, calls, shopTest as test } from "#test/setup/shop.ts";

const notFound = HttpStatus.fromLiteral("NotFound");
const serverError = HttpStatus.fromLiteral("InternalServerError");
const scripts = "**/assets/*.js";
const allFlags = "25 flags";

const onSearch =
  (handle: (route: Route) => Promise<void> | void) => async (route: Route) => {
    if (Str.includes("flags.hits")(callOf(route))) {
      await handle(route);

      return;
    }

    await route.fallback();
  };

const isCrash = (message: ConsoleMessage) =>
  Str.includes("/FlagsPage[/projects/kiosk/flags#0] failed")(message.text());

test.describe("the states of a page", () => {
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

  test("a page starts at its top after a user tried again", async ({
    page,
    shop: { problem, retry },
  }) => {
    await page.route(calls, async (route) => {
      await route.abort();
    });

    await page.getByRole("link", { exact: true, name: "Audit log" }).click();

    await expect(problem).toBeVisible();

    await page.unroute(calls);

    await retry.click();

    await expect(page.getByText("50 changes shown")).toBeAttached();

    await expect(retry).toBeHidden();

    expect(
      await page.evaluate(() => ({
        isContentFocused: document.activeElement?.matches("div:has(li)"),
        scrollY,
      }))
    ).toStrictEqual({ isContentFocused: true, scrollY: 0 });
  });

  test("the search opens again after it loaded what was missing", async ({
    page,
    shop: _shop,
  }) => {
    const search = page.getByRole("combobox", { name: "Go to a flag" });
    const list = page.getByRole("listbox", { name: "Go to a flag" });

    await page.route(
      calls,
      onSearch(async (route) => {
        await route.fulfill({ status: serverError });
      })
    );

    await search.click();

    await expect(
      page.getByText("An error happened on the server. It is not your fault.")
    ).toBeVisible();

    await page.unroute(calls);

    const call = Promise.withResolvers<Route>();

    await page.route(calls, onSearch(call.resolve));

    await search.press("ControlOrMeta+k");

    await expect(list).toHaveCount(0);

    const route = await call.promise;

    await route.continue();

    await expect(list.getByRole("option")).not.toHaveCount(0);
  });

  test("the search opens the best flag after an Enter before the first answer", async ({
    page,
    shop: _shop,
  }) => {
    const search = page.getByRole("combobox", { name: "Go to a flag" });
    const isTyped = Promise.withResolvers<undefined>();

    await page.route(
      calls,
      onSearch(async (route) => {
        await isTyped.promise;

        await route.continue();
      })
    );

    await search.click();

    await search.fill("apple");

    await search.press("Enter");

    isTyped.resolve(undefined);

    await expect(page).toHaveURL("/projects/kiosk/flags/apple-pay");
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
