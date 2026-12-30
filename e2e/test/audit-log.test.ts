import { expect } from "@playwright/test";

import { shopTest as test } from "#test/setup/shop.ts";

test.describe("the audit log", () => {
  test("a user finds who changed a flag, and opens the change", async ({
    page,
    shop: _shop,
  }) => {
    const flag = "Advice for the right size";

    const change = page
      .getByRole("listitem")
      .filter({ hasText: `changed the rules of ${flag} in Production.` });

    await page.goto("/projects/kiosk/flags/size-advisor?env=production");

    await page.getByRole("switch", { name: "The flag is on" }).click();

    await page.getByRole("button", { name: /^Review/u }).click();

    await page
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(page.getByText("Saved in Production")).toBeVisible();

    await page.getByRole("link", { exact: true, name: "Audit log" }).click();

    await expect(
      page.getByRole("heading", { exact: true, name: "Audit log" })
    ).toBeVisible();

    await expect(change).toContainText("First Owner");

    await change.getByRole("link", { name: flag }).click();

    await expect(page).toHaveURL(
      "/projects/kiosk/flags/size-advisor?env=production&revision=1&view=history"
    );

    await expect(
      page.getByRole("heading", { name: "Version 1" })
    ).toBeFocused();
  });
});
