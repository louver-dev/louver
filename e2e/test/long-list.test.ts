import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

const atOnce = 1;
const untilLastTab = 10_000;

const linkTo = (page: Page, name: string) =>
  page.getByRole("link", { exact: true, name });

const openList = async (page: Page) => {
  await page.goto("/projects/kiosk/flags");

  await expect(page.getByText("175 flags", { exact: true })).toBeVisible();
};

const readScroll = async (page: Page) =>
  await page.evaluate(() => Math.round(scrollY));

const scrollDown = async (page: Page, top: number) => {
  await page.evaluate((height) => {
    scrollTo({ behavior: "instant", top: height });
  }, top);
};

const nextLinkKey = (browserName: string) =>
  browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";

test.describe("a long list of flags", () => {
  test.use({ moreFlags: 150 });

  test("a user scrolls to the last flag", async ({ page, shop: _shop }) => {
    await openList(page);

    await expect(linkTo(page, "Part 1")).toBeHidden();

    await scrollDown(page, 10_000);

    await expect(linkTo(page, "Part 1")).toBeInViewport();
  });

  test("a user comes back to the same place", async ({ page, shop: _shop }) => {
    await openList(page);

    await scrollDown(page, 5000);

    await expect(linkTo(page, "Part 40")).toBeInViewport();

    const place = await readScroll(page);

    await linkTo(page, "Part 40").click();

    await expect(page.getByRole("heading", { name: "Part 40" })).toBeVisible();

    await page.goBack();

    await expect(linkTo(page, "Part 40")).toBeInViewport();

    expect(await readScroll(page)).toBe(place);
  });

  test("a user is at the same place after a reload", async ({
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await scrollDown(page, 5000);

    await expect(linkTo(page, "Part 40")).toBeInViewport();

    const place = await readScroll(page);

    await page.reload();

    await expect(linkTo(page, "Part 40")).toBeInViewport();

    expect(await readScroll(page)).toBe(place);
  });

  test("the keyboard goes on past the first part of the list", async ({
    browserName,
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await expect(linkTo(page, "Part 125")).toBeHidden();

    await linkTo(page, "Part 140").focus();

    await expect(async () => {
      await page.keyboard.press(nextLinkKey(browserName));

      await expect(linkTo(page, "Part 125")).toBeFocused({ timeout: atOnce });
    }).toPass({ intervals: [0], timeout: untilLastTab });
  });
});
