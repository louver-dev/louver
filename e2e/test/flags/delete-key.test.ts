import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { keptByBrowser } from "#test/setup/history.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const email = "zoe@example.com";

const button = (page: Pick<Page, "getByRole">, name: string) =>
  page.getByRole("button", { exact: true, name });

const saveException = async (page: Page) => {
  await page.goto("/projects/kiosk/flags/new-checkout?env=production");

  await button(page, "Add exception").click();

  await page.getByLabel("Keys", { exact: true }).fill(email);

  await page.getByLabel("Keys", { exact: true }).press("Enter");

  await page.getByRole("button", { name: /^Review/u }).click();

  await button(page, "Save in Production").click();

  await expect(button(page, `Person is mira or ${email}`)).toBeVisible();
};

test.describe("the page that deletes a key", () => {
  test("an owner deletes an email from a flag, and the history says so", async ({
    page,
    shop: _shop,
  }) => {
    await saveException(page);

    await page.getByRole("link", { name: "Delete a key" }).click();

    await page.getByLabel("Key", { exact: true }).fill(email);

    await page.getByLabel("Key", { exact: true }).press("Enter");

    await expect(page.getByText("Production loses one entry.")).toBeVisible();

    const kept = await keptByBrowser(page);

    await button(page, "Delete everywhere").click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete everywhere" })
      .click();

    await expect(
      page.getByText("Louver deleted the key from one flag.")
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Sections" })
      .getByRole("link", { exact: true, name: "Flags" })
      .click();

    await page.getByRole("link", { name: "New checkout" }).click();

    await expect(button(page, "Person is mira")).toBeVisible();

    await page.getByRole("link", { name: /^History/u }).click();

    await expect(
      page.getByText(/^A key was deleted from this version on/u)
    ).toBeVisible();

    expect(kept).not.toContain(email);
  });
});
