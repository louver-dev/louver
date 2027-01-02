import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { visit } from "#test/setup/late-code.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const list = "/projects/kiosk/flags";
const flagsThatAreOff = `${list}?state=off`;

const searchIn = (page: Pick<Page, "getByRole">) =>
  page.getByRole("searchbox", { name: "Search flags" });

test.describe("the list of flags", () => {
  test("a user finds a flag with the keyboard alone, and comes back to the search", async ({
    page,
    shop: _shop,
  }) => {
    await visit(page, list);

    await page.keyboard.press("/");

    await expect(searchIn(page)).toBeFocused();

    await page.keyboard.type("apple");

    await expect(page.getByText("1 of 25 flags")).toBeVisible();

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(`${list}/apple-pay`);

    await page.goBack();

    await expect(searchIn(page)).toHaveValue("apple");

    await page.getByRole("button", { name: "Clear the search" }).click();

    await expect(page.getByText("25 flags", { exact: true })).toBeVisible();
  });

  test("an open filter closes after Back, and the keyboard goes on at its button", async ({
    page,
    shop: _shop,
  }) => {
    await visit(page, list);

    const filter = page.getByRole("button", { name: /^State/u });

    await filter.click();

    await page.getByRole("checkbox", { name: /^Off/u }).click();

    await expect(page).toHaveURL(flagsThatAreOff);

    await expect(filter).toHaveAttribute("aria-expanded", "true");

    await page.goBack();

    await expect(filter).toHaveAttribute("aria-expanded", "false");

    await expect(filter).toBeFocused();
  });

  test("the sheet with the filters closes after Back, and the keyboard goes on at its button", async ({
    page,
    shop: _shop,
  }) => {
    await page.setViewportSize({ height: 844, width: 390 });

    await visit(page, list);

    const opener = page.getByRole("button", { name: /^Filter/u });

    await opener.click();

    await page.getByRole("checkbox", { name: /^Off/u }).click();

    await expect(page).toHaveURL(flagsThatAreOff);

    await page.goBack();

    await expect(page.getByRole("dialog")).toBeHidden();

    await expect(opener).toBeFocused();
  });

  test("a tablet gets fewer columns, and a phone gets one sheet with the filters", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(flagsThatAreOff);

    await page.setViewportSize({ height: 900, width: 1000 });

    await expect(
      page.getByRole("columnheader", { name: "Maintainer" })
    ).toBeHidden();

    const last = await page
      .getByRole("columnheader", { name: "Last change" })
      .boundingBox();

    expect(Math.round((last?.x ?? 0) + (last?.width ?? 0))).toBe(1000);

    await page.setViewportSize({ height: 844, width: 390 });

    await page.getByRole("button", { name: /^Filter/u }).click();

    const sheet = page.getByRole("dialog", { name: "Filter and sort" });

    await sheet.getByRole("button", { name: "Reset" }).click();

    await sheet.getByRole("button", { name: "Show 25 flags" }).click();

    await expect(sheet).toBeHidden();

    await searchIn(page).fill("results search");

    await expect(page.getByText("1 of 25 flags")).toBeVisible();
  });

  test("a user filters the flags, and the filter is still there after a reload", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(list);

    await page.getByRole("button", { name: "State", exact: true }).click();

    await page.getByRole("checkbox", { name: /^Off/u }).check();

    await expect(page.getByText("5 of 25 flags")).toBeVisible();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("button", { name: /^State/u })).toBeFocused();

    const response = await page.reload();

    expect(await response?.text()).toContain("Chat with the support");

    await expect(page.getByText("5 of 25 flags")).toBeVisible();

    await expect(
      page.getByRole("link", { name: "Apple Pay", exact: true })
    ).toBeHidden();
  });

  test("a user sees at once what another user creates", async ({
    colleague,
    page,
  }) => {
    await page.goto(flagsThatAreOff);

    await expect(page.getByText("5 of 25 flags")).toBeVisible();

    await colleague.goto(list);

    await colleague.getByRole("button", { name: "New flag" }).click();

    await colleague
      .getByLabel("Name", { exact: true })
      .fill("Color of the button");

    await colleague.getByRole("radio", { name: "Own variants" }).check();

    await colleague.getByLabel("Name of variant 1").fill("blue");

    await colleague.getByLabel("Value of variant 1").fill('"#0044cc"');

    await colleague.getByLabel("Name of variant 2").fill("red");

    await colleague.getByLabel("Value of variant 2").fill("#cc2200");

    await colleague.getByRole("button", { name: "Create flag" }).click();

    await expect(colleague.getByLabel("Value of variant 2")).toBeFocused();

    await colleague.getByLabel("Value of variant 2").fill('"#cc2200"');

    await colleague.keyboard.press("Enter");

    await expect(colleague).toHaveURL(`${list}/color-of-the-button`);

    await expect(
      colleague.getByRole("heading", { name: "Color of the button" })
    ).toBeVisible();

    await expect(page.getByText("5 of 26 flags")).toBeVisible();
  });
});
