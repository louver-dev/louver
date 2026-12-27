import { expect } from "@playwright/test";
import * as Arr from "effect/Array";

import { flagsCode, holdCode } from "../setup/late-code.ts";
import { enterPassword, shopTest as test } from "../setup/shop.ts";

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

  test("a person signs in even if the code of the next page never comes", async ({
    installation: { addShop },
    page,
  }) => {
    await addShop();

    await page.clock.install();

    await page.route("**/assets/workspace-*.js", async () => {
      await Promise.withResolvers<undefined>().promise;
    });

    await page.goto("/sign-in?next=/projects/kiosk/flags");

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
