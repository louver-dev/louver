import { expect } from "@playwright/test";
import * as Str from "effect/String";

import { shopTest as test } from "#test/setup/shop.ts";

test.describe("the attributes that a person enters", () => {
  test("a user enters one, finds it again, and makes a rule with it", async ({
    page,
    shop: _shop,
  }) => {
    const button = (name: string) =>
      page.getByRole("button", { exact: true, name });

    const tier = page.getByRole("rowheader", { name: /^tier/u });

    await page.goto("/projects/kiosk/settings?view=attributes");

    await button("New attribute").click();

    await page.getByLabel("Attribute", { exact: true }).fill("tier");

    await page.getByLabel("Values", { exact: true }).fill("gold, silver");

    await button("Save attribute").click();

    await expect(tier).toBeVisible();

    await button("New attribute").click();

    await page.getByLabel("Attribute", { exact: true }).fill("note");

    await page.getByLabel("Values", { exact: true }).fill(Str.repeat("x", 256));

    await button("Save attribute").click();

    await expect(
      page.getByRole("button", { name: "Delete: note" })
    ).toBeInViewport({ ratio: 1 });

    await page.getByRole("searchbox", { name: "Search attributes" }).fill("si");

    await expect(page).toHaveURL(/query=si/u);

    await page.reload();

    await expect(page.getByRole("rowheader")).toHaveText([/^tier/u]);

    await page.goto("/projects/kiosk/flags/express-delivery?env=production");

    await button("Add rule").click();

    await page.getByLabel("Attribute", { exact: true }).click();

    await page.getByRole("option", { exact: true, name: "tier" }).click();

    await page.getByRole("checkbox", { exact: true, name: "gold" }).click();

    await expect(
      page.getByRole("button", { name: /tier is gold/u })
    ).toBeVisible();
  });
});
