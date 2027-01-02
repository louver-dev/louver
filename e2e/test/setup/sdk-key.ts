import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/** Creates an SDK key for a server on the settings of a project, and returns it. */
export const createKey = async (page: Page) => {
  await page.getByRole("button", { name: "New SDK key" }).click();

  await page.getByLabel("Name").fill("Checkout");

  await page.getByLabel("Name").press("Enter");

  await page.getByRole("button", { name: "Copy" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Copied" })
  ).toHaveCount(1);

  const sdkKey = await page.getByLabel("SDK key", { exact: true }).inputValue();

  await page.getByRole("button", { name: "Done" }).click();

  return sdkKey;
};
