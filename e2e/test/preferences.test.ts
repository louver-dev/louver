import { expect } from "@playwright/test";

import { shopTest as test } from "#test/setup/shop.ts";

test.describe("the preferences of a user", () => {
  test("the language and the theme are still there after a reload", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/profile");

    const choose = async (name: string) => {
      const saved = page.waitForResponse("/louver/preferences");

      await page.getByRole("button", { name, exact: true }).click();

      await saved;
    };

    await choose("Dark");

    await choose("Deutsch");

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();

    const response = await page.reload();

    const html = await response?.text();

    expect(html).toMatch(/<html[^>]* lang="de"/u);

    expect(html).toMatch(/<html[^>]* data-theme="dark"/u);

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();

    await expect(page.getByRole("document")).toHaveCSS("color-scheme", "dark");
  });
});
