import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

type Tab = Pick<Page, "getByRole" | "getByText">;

const button = (page: Tab, name: string) =>
  page.getByRole("button", { exact: true, name });

const save = async (page: Tab) => {
  await page.getByRole("button", { name: /^Review/u }).click();

  await button(page, "Save in Production").click();
};

const saved = (page: Tab) => page.getByText("Saved in Production");

const createSegment = async (page: Page) => {
  await page.goto("/projects/kiosk/segments?env=production");

  await button(page, "New segment").click();

  await page.getByLabel("Name", { exact: true }).fill("Beta testers");

  await page.keyboard.press("Enter");
};

const addKeys = async (page: Page) => {
  await button(page, "Add keys").click();

  await page.getByLabel("Keys", { exact: true }).fill("ann\nbob smith\n");

  await page.keyboard.press("Enter");
};

test.describe("the segments of a project", () => {
  test("a user creates a segment from copied columns of keys and values", async ({
    page,
    shop: _shop,
  }) => {
    await createSegment(page);

    await expect(
      page.getByRole("heading", { level: 1, name: "Beta testers" })
    ).toBeFocused();

    await addKeys(page);

    await expect(button(page, "Add keys")).toBeFocused();

    await expect(button(page, "Person is ann or bob smith")).toBeVisible();

    await button(page, "Add rule").click();

    await page.getByRole("combobox", { name: "Attribute" }).fill("country");

    await page.getByRole("textbox", { name: "Values" }).fill("DE\nAT\nCH");

    await expect(
      page.getByRole("button", { name: /country is DE, AT, or CH/u })
    ).toBeVisible();

    await save(page);

    await expect(saved(page)).toBeVisible();
  });

  test("a segment decides who gets a flag, and cannot be deleted while it does", async ({
    page,
    shop: _shop,
  }) => {
    await createSegment(page);

    await addKeys(page);

    await save(page);

    await expect(saved(page)).toBeVisible();

    await test.step("use the segment in a rule of a flag", async () => {
      await page.goto("/projects/kiosk/flags/new-checkout?env=production");

      await button(page, "Add rule for a segment").click();

      await page
        .getByRole("combobox", { exact: true, name: "Segment" })
        .selectOption("Beta testers");

      await save(page);

      await expect(saved(page)).toBeVisible();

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
});
