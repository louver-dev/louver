import { expect } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

test("a user finds in the audit log who changed a flag, and opens the change", async ({
  page,
  shop: _shop,
}) => {
  const change = page
    .getByRole("listitem")
    .filter({ hasText: "changed the rules of New checkout in Production." })
    .first();

  await page.goto("/projects/kiosk/flags/new-checkout?env=production");

  await test.step("change the flag", async () => {
    await page.getByRole("switch", { name: "The flag is on" }).click();

    await page.getByRole("button", { name: /^Review/u }).click();

    await page
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(page.getByText("Saved in Production")).toBeVisible();
  });

  await test.step("find the change in the log", async () => {
    await page.getByRole("link", { exact: true, name: "Audit log" }).click();

    await expect(
      page.getByRole("heading", { exact: true, name: "Audit log" })
    ).toBeVisible();

    await expect(change).toContainText("First Owner");
  });

  await test.step("filter by environment", async () => {
    const pick = async (environment: string) => {
      await page.getByRole("checkbox", { name: environment }).click();
    };

    await page
      .getByRole("group", { name: "Filter" })
      .getByRole("button", { name: "Environment" })
      .click();

    await pick("Staging");

    await expect(page).toHaveURL(/env=staging/u);

    await expect(change).toBeHidden();

    await pick("Production");

    await expect(change).toBeVisible();

    await page.keyboard.press("Escape");
  });

  await test.step("open the flag from the entry", async () => {
    await change.getByRole("link", { name: "New checkout" }).click();

    await expect(page).toHaveURL(
      "/projects/kiosk/flags/new-checkout?env=production&view=history"
    );

    await expect(
      page.getByRole("heading", { exact: true, name: "New checkout" })
    ).toBeVisible();
  });
});
