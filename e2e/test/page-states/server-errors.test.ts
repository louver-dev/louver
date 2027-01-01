import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Str from "effect/String";

import { callOf, calls, shopTest as test } from "#test/setup/shop.ts";

const copyOf = (page: Page) =>
  page.getByRole("button", { name: /^Copy: [-\da-f]{36}$/u });

const crashAt = async (page: Page, call: string) => {
  await page.route(calls, async (route) => {
    await route.continue({
      postData: Str.replace(callOf(route), call, "flags.nothing"),
    });
  });
};

test.describe("an error of the server", () => {
  test("a user finds an error of the server in its log with the ID", async ({
    installation: { logLineWith },
    page,
    shop: { openFlags, problem },
  }) => {
    await crashAt(page, "flags.page");

    await openFlags();

    await expect(problem).toBeVisible();

    const copy = copyOf(page);

    await expect(copy).toBeVisible();

    const [text = ""] = await copy.allTextContents();

    const requestId = Str.slice(-36)(text);

    expect(await logLineWith(requestId)).toContain('"failure":"UnknownTag"');

    await page.getByRole("button", { name: "Close the message" }).click();

    await expect(copy).toBeHidden();
  });

  test("a page that the server sent with an error shows the ID", async ({
    page,
    shop: _shop,
  }) => {
    const requestId = "01a2d1c9-3cb4-770d-b81c-2524713784b0";

    await page.route(
      "/projects/kiosk/settings",
      async (route) => {
        const response = await route.fetch();

        const html = await response.text();

        await route.fulfill({
          response,
          body: Str.replace(
            html,
            'name="server-error" content=""',
            `name="server-error" content="${requestId}"`
          ),
        });
      },
      { times: 1 }
    );

    await page.reload();

    await expect(
      page.getByRole("button", { name: `Copy: ${requestId}` })
    ).toBeVisible();
  });

  test("shows its ID in front of the dialog that could not save", async ({
    page,
    shop: { openFlags },
  }) => {
    await openFlags();

    await crashAt(page, "flags.create");

    await page.getByRole("button", { name: "New flag" }).click();

    const dialog = page.getByRole("dialog", { name: "New flag" });

    await dialog.getByLabel("Name").fill("Night checkout");

    await dialog.getByRole("button", { name: "Create flag" }).click();

    await copyOf(page).click();

    await expect(page.getByText("Copied")).toBeAttached();

    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Close the message" }).click();

    await expect(copyOf(page)).toBeHidden();

    await expect(dialog.getByLabel("Name")).toHaveValue("Night checkout");
  });

  test("leaves the navigation in reach", async ({
    page,
    shop: { openFlags },
  }) => {
    await page.setViewportSize({ height: 720, width: 1100 });

    await crashAt(page, "flags.page");

    await openFlags();

    await expect(copyOf(page)).toBeVisible();

    await page.getByRole("button", { name: "First Owner" }).click();

    await page.getByText("Sign out").click({ trial: true });

    await page.keyboard.press("Escape");

    await page.setViewportSize({ height: 720, width: 390 });

    await page.getByRole("button", { name: "Menu" }).click();

    await page
      .getByRole("dialog")
      .getByRole("link", { name: "Segments" })
      .click();

    await expect(page).toHaveURL("/projects/kiosk/segments");

    await expect(copyOf(page)).toBeVisible();
  });

  test("leaves the warning about old results in sight", async ({
    page,
    shop: _shop,
  }) => {
    await page.setViewportSize({ height: 600, width: 800 });

    await page.goto("/projects/kiosk/flags");

    await crashAt(page, "flags.page");

    await page.getByRole("searchbox").fill("night");

    const warning = page.getByText(/^Louver cannot search/u);

    await expect(warning).toBeVisible();

    const message = page.getByRole("dialog", { name: /^An error happened/u });

    await expect(message).toBeVisible();

    const top = await warning.evaluate(
      (one) => one.getBoundingClientRect().top
    );

    const bottom = await message.evaluate(
      (one) => one.getBoundingClientRect().bottom
    );

    expect(bottom).toBeLessThan(top);
  });
});
