import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

type Tab = Pick<Page, "getByRole" | "getByText">;

const button = (page: Tab, name: string) =>
  page.getByRole("button", { exact: true, name });

const save = async (page: Tab) => {
  await page.getByRole("button", { name: /^Review/u }).click();

  await button(page, "Save in Production").click();

  await expect(page.getByText("Saved in Production")).toBeVisible();
};

test("a segment decides who gets a flag, and cannot be deleted while it does", async ({
  page,
  shop: _shop,
}) => {
  await page.goto("/projects/kiosk/segments?env=production");

  await test.step("create a segment", async () => {
    await button(page, "New segment").click();

    await page.getByLabel("Name", { exact: true }).fill("Beta testers");

    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { level: 1, name: "Beta testers" })
    ).toBeFocused();
  });

  await test.step("put a copied column of keys in it", async () => {
    await button(page, "Add keys").click();

    await page.getByLabel("Keys", { exact: true }).fill("ann\nbob smith\n");

    await page.keyboard.press("Enter");

    await expect(button(page, "Add keys")).toBeFocused();

    await expect(button(page, "Person is ann or bob smith")).toBeVisible();
  });

  await test.step("do the same with the values of a rule, and save both", async () => {
    await button(page, "Add rule").click();

    await page.getByRole("combobox", { name: "Attribute" }).fill("country");

    await page.getByRole("textbox", { name: "Values" }).fill("DE\nAT\nCH");

    await expect(
      page.getByRole("button", { name: /country is DE, AT, or CH/u })
    ).toBeVisible();

    await save(page);
  });

  await test.step("use the segment in a rule of a flag", async () => {
    await page.goto("/projects/kiosk/flags/new-checkout?env=production");

    await button(page, "Add rule for a segment").click();

    await page
      .getByRole("combobox", { exact: true, name: "Segment" })
      .selectOption("Beta testers");

    await save(page);

    await page.getByRole("textbox", { name: "Person" }).fill("ann");

    await button(page, "Check").click();

    await expect(
      page.getByText("Rule 2 fits: Segment is Beta testers.")
    ).toBeVisible();
  });

  await test.step("see why nobody can delete the segment now", async () => {
    await page.getByRole("link", { name: "Open Beta testers" }).click();

    await button(page, "Delete").click();

    const refusal = page.getByRole("alertdialog", {
      name: "Beta testers is still in use",
    });

    await refusal.getByRole("link", { name: "New checkout" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "New checkout" })
    ).toBeVisible();
  });
});
