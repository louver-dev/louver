import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

const list = "/projects/kiosk/flags";
const flagsThatAreOff = `${list}?state=off`;

const searchIn = (page: Pick<Page, "getByRole">) =>
  page.getByRole("searchbox", { name: "Search flags" });

test.describe("the list of flags", () => {
  test("a user finds and opens a flag with the keyboard alone", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(list);

    await expect(page.getByText("25 flags", { exact: true })).toBeVisible();

    await page.keyboard.press("/");

    await expect(searchIn(page)).toBeFocused();

    await page.keyboard.type("apple");

    await expect(page.getByText("1 of 25 flags")).toBeVisible();

    await expect(searchIn(page)).toBeFocused();

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(`${list}/apple-pay`);
  });

  test("a search is still there after Back, until the user clears it", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(list);

    await searchIn(page).fill("apple");

    await searchIn(page).press("Enter");

    await expect(page).toHaveURL(`${list}/apple-pay`);

    await page.goBack();

    await expect(searchIn(page)).toHaveValue("apple");

    await page.getByRole("button", { name: "Clear the search" }).click();

    await expect(page.getByText("25 flags", { exact: true })).toBeVisible();
  });

  test("fewer columns fill the width of a tablet", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(list);

    await page.setViewportSize({ height: 900, width: 1000 });

    await expect(
      page.getByRole("columnheader", { name: "Maintainer" })
    ).toBeHidden();

    const last = await page
      .getByRole("columnheader", { name: "Last change" })
      .boundingBox();

    expect(Math.round((last?.x ?? 0) + (last?.width ?? 0))).toBe(1000);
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

  test("a user leaves the form for a new flag with Escape", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(list);

    const open = page.getByRole("button", { name: "New flag" });

    await open.click();

    await expect(page.getByLabel("Name", { exact: true })).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog")).toBeHidden();

    await expect(open).toBeFocused();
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

  test("a user takes the filter away and finds a flag on a phone", async ({
    page,
    shop: _shop,
  }) => {
    await page.setViewportSize({ height: 844, width: 390 });

    await page.goto(flagsThatAreOff);

    await page.getByRole("button", { name: /^Filter/u }).click();

    const sheet = page.getByRole("dialog", { name: "Filter and sort" });

    await sheet.getByRole("button", { name: "Reset" }).click();

    await sheet.getByRole("button", { name: "Show 25 flags" }).click();

    await expect(sheet).toBeHidden();

    await searchIn(page).fill("results search");

    await expect(
      page.getByRole("link", { name: "Order of search results", exact: true })
    ).toBeVisible();

    await expect(page.getByText("1 of 25 flags")).toBeVisible();
  });
});
