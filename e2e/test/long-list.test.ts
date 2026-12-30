import { expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

import { callOf, calls, shopTest as test } from "#test/setup/shop.ts";

const atOnce = 1;
const untilLastTab = 10_000;

const linkTo = (page: Page, name: string) =>
  page.getByRole("link", { exact: true, name });

const openList = async (page: Page) => {
  await page.goto("/projects/kiosk/flags");

  await expect(page.getByText("175 flags", { exact: true })).toBeVisible();
};

const scrollDown = async (page: Page, top: number) => {
  await page.evaluate((height) => {
    scrollTo({ behavior: "instant", top: height });
  }, top);
};

const placeAtPart40 = async (page: Page) => {
  await expect(linkTo(page, "Part 40")).toBeInViewport();

  return await page.evaluate(() => Math.round(scrollY));
};

const nextLinkKey = (browserName: string) =>
  browserName === "webkit" && process.platform === "darwin" ? "Alt+Tab" : "Tab";

test.describe("a long list of flags", () => {
  test.use({ moreFlags: 150 });

  test("a user scrolls to the last flag, and is at the same place after Back and a reload", async ({
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await expect(linkTo(page, "Part 1")).toBeHidden();

    await scrollDown(page, 5000);

    const place = await placeAtPart40(page);

    await linkTo(page, "Part 40").click();

    await expect(page.getByRole("heading", { name: "Part 40" })).toBeVisible();

    await page.goBack();

    expect(await placeAtPart40(page)).toBe(place);

    await page.reload();

    expect(await placeAtPart40(page)).toBe(place);

    await scrollDown(page, 10_000);

    await expect(linkTo(page, "Part 1")).toBeInViewport();
  });

  test.describe("in a high window", () => {
    test.use({ viewport: { height: 4000, width: 1280 } });

    test("a search that starts while more flags load has all its flags", async ({
      page,
      shop: _shop,
    }) => {
      const more = Promise.withResolvers<Route>();

      await page.route(calls, async (route) => {
        if (/"flags\.page".*"query":"".*"rows":100/u.test(callOf(route))) {
          more.resolve(route);

          return;
        }

        await route.continue();
      });

      await openList(page);

      await more.promise;

      await page.getByRole("searchbox", { name: "Search flags" }).fill("part");

      await expect(page.getByText("150 of 175 flags")).toBeVisible();

      await expect(page.getByRole("link", { name: /^Part/u })).toHaveCount(150);
    });
  });

  test("the keyboard goes on past the first part of the list", async ({
    browserName,
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await expect(linkTo(page, "Part 120")).toBeHidden();

    await linkTo(page, "Part 125").focus();

    await expect(linkTo(page, "Part 120")).toBeVisible();

    await expect(async () => {
      await page.keyboard.press(nextLinkKey(browserName));

      await expect(linkTo(page, "Part 120")).toBeFocused({ timeout: atOnce });
    }).toPass({ intervals: [0], timeout: untilLastTab });
  });
});
