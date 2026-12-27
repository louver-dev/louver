import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

const changeOf = (page: Pick<Page, "getByRole">, flag: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: `changed the rules of ${flag} in Production.` });

test.describe("the audit log", () => {
  test("a user finds who changed a flag, and opens the change", async ({
    page,
    shop: _shop,
  }) => {
    const flag = "Advice for the right size";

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

    await expect(changeOf(page, flag)).toContainText("First Owner");

    await changeOf(page, flag).getByRole("link", { name: flag }).click();

    await expect(page).toHaveURL(
      "/projects/kiosk/flags/size-advisor?env=production&view=history"
    );

    await expect(
      page.getByRole("heading", { exact: true, name: flag })
    ).toBeVisible();
  });

  test("a user filters the changes by environment", async ({
    page,
    shop: _shop,
  }) => {
    const change = changeOf(page, "Chat with the support");

    await page.goto("/projects/kiosk/audit-log");

    await expect(change).toBeVisible();

    await page
      .getByRole("group", { name: "Filter" })
      .getByRole("button", { name: "Environment" })
      .click();

    await page.getByRole("checkbox", { name: "Staging" }).click();

    await expect(page).toHaveURL(/env=staging/u);

    await expect(change).toBeHidden();

    await page.getByRole("checkbox", { name: "Production" }).click();

    await expect(change).toBeVisible();
  });
});
