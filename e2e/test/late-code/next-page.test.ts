import { expect } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

import { flagsCode, holdCode } from "#test/setup/late-code.ts";
import { enterPassword, shopTest as test } from "#test/setup/shop.ts";

test.describe("the code of the next page", () => {
  test("the code of the other pages comes once the first page works", async ({
    page,
    shop: { openFlags },
  }) => {
    await expect
      .poll(async () =>
        Arr.map(await page.requests(), (request) => request.url())
      )
      .toContainEqual(expect.stringContaining("/assets/flags-"));

    await page.route(flagsCode, async (route) => {
      await route.abort();
    });

    await openFlags();

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a user can go on in an open menu when the next page arrives", async ({
    page,
    shop: { openFlags },
  }) => {
    const loadCode = await holdCode(page, flagsCode);

    await page.reload();

    await openFlags();

    await page.getByRole("button", { name: "Project Kiosk" }).click();

    await expect(
      page.getByRole("menuitem", { name: "New project" })
    ).toBeVisible();

    loadCode();

    await expect(page.getByText("25 flags")).toBeVisible();

    await page.keyboard.press("End");

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL("/new-project");
  });

  test("the code of the next page comes before a person signs in", async ({
    installation: { addShop },
    page,
  }) => {
    await addShop();

    const isLoading = page.waitForRequest(flagsCode);

    await page.goto("/sign-in?next=/projects/kiosk/flags");

    await isLoading;

    await page.route(flagsCode, async (route) => {
      await route.abort();
    });

    await enterPassword(page);

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a person signs in even if the code of the next page did not come before", async ({
    installation: { addShop },
    page,
  }) => {
    await addShop();

    await page.route(flagsCode, async (route) => {
      await route.abort();
    });

    const isMissing = page.waitForEvent("requestfailed", (request) =>
      Str.includes("/assets/flags-")(request.url())
    );

    await page.goto("/sign-in?next=/projects/kiosk/flags");

    await isMissing;

    await page.unroute(flagsCode);

    await enterPassword(page);

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a person signs in even if the code of the next page never comes", async ({
    installation: { addShop },
    page,
  }) => {
    await addShop();

    await page.clock.install();

    await page.route("**/assets/workspace-*.js", async () => {
      await Promise.withResolvers<undefined>().promise;
    });

    await page.goto("/sign-in?next=/projects/kiosk/flags", {
      waitUntil: "commit",
    });

    await expect(page.getByLabel("Email")).toBeFocused();

    const isSignedIn = page.waitForResponse("**/louver/auth/sign-in/email");

    await enterPassword(page);

    await isSignedIn;

    await page.clock.fastForward("00:11");

    await page.waitForURL("/projects/kiosk/flags", { waitUntil: "commit" });

    await expect(
      page.getByRole("link", { name: "Skip to content" })
    ).toBeVisible();
  });
});
