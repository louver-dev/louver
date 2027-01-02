import { expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";

import { reload } from "#test/setup/late-code.ts";
import { nextKey } from "#test/setup/next-key.ts";
import { callOf, calls, shopTest as test } from "#test/setup/shop.ts";

const atOnce = 1;
const longEnough = 10_000;

const linkTo = (page: Page, name: string) =>
  page.getByRole("link", { name: `${name} of` });

const openList = async (page: Page, search = "") => {
  await page.goto(`/projects/kiosk/flags${search}`);

  await expect(page.getByText(/175 flags$/u)).toBeVisible();
};

const scrollToEnd = async (page: Page) => {
  await expect(async () => {
    await page.evaluate(() => {
      scrollTo({ behavior: "instant", top: document.body.scrollHeight });
    });

    await expect(linkTo(page, "Part 1")).toBeInViewport({ timeout: atOnce });
  }).toPass({ timeout: longEnough });
};

const placeAtPart25 = async (page: Page) => {
  await expect(linkTo(page, "Part 25")).toBeInViewport();

  return await page.evaluate(() => Math.round(scrollY));
};

const heightOf = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight);

const reloadWholeList = async (page: Page) => {
  await openList(page, "?state=new");

  await scrollToEnd(page);

  await page.evaluate(() => {
    scrollTo({ behavior: "instant", top: 0 });
  });

  const height = await heightOf(page);

  await page.reload();

  await expect(linkTo(page, "Part 150")).toBeVisible();

  await expect(linkTo(page, "Part 1")).toBeHidden();

  await expect.poll(() => heightOf(page)).toBe(height);

  return height;
};

test.describe("a long list of flags", () => {
  test.use({ moreFlags: 150 });

  test("a user scrolls to the last flag, and is at the same place after Back and a reload", async ({
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await expect(linkTo(page, "Part 1")).toBeHidden();

    await scrollToEnd(page);

    await linkTo(page, "Part 25").scrollIntoViewIfNeeded();

    const place = await placeAtPart25(page);

    await linkTo(page, "Part 25").click();

    await expect(
      page.getByRole("heading", { name: "Part 25 of" })
    ).toBeVisible();

    await page.goBack();

    expect(await placeAtPart25(page)).toBe(place);

    await page.reload();

    expect(await placeAtPart25(page)).toBe(place);

    await scrollToEnd(page);

    await expect(linkTo(page, "Part 1")).toBeInViewport();
  });

  test("a user is at the same place after a reload and Back, also if the list is late", async ({
    page,
    shop: _shop,
  }) => {
    await openList(page);

    await scrollToEnd(page);

    await linkTo(page, "Part 25").scrollIntoViewIfNeeded();

    const place = await placeAtPart25(page);

    await linkTo(page, "Part 25").click();

    const title = page.getByRole("heading", { name: "Part 25 of" });

    await expect(title).toBeVisible();

    await page.getByRole("link", { exact: true, name: "Segments" }).click();

    await expect(
      page.getByRole("heading", { exact: true, name: "Segments" })
    ).toBeVisible();

    await reload(page);

    await page.goBack();

    await expect(title).toBeVisible();

    const isLate = Promise.withResolvers<undefined>();

    await page.route(calls, async (route) => {
      await isLate.promise;

      await route.continue();
    });

    await page.goBack();

    await expect(page.getByText("Loading", { exact: true })).toBeVisible();

    isLate.resolve(undefined);

    await expect.poll(() => placeAtPart25(page)).toBe(place);
  });

  test("another search after a reload makes the page shorter", async ({
    page,
    shop: _shop,
  }) => {
    const before = await reloadWholeList(page);

    await page.getByRole("searchbox", { name: "Search flags" }).fill("part 1");

    await expect(page.getByText("62 of 175 flags")).toBeVisible();

    expect(await heightOf(page)).toBeLessThan(before / 2);
  });

  test("another filter after a reload makes the page shorter", async ({
    page,
    shop: _shop,
  }) => {
    const before = await reloadWholeList(page);

    await page.getByRole("button", { exact: true, name: "Tag" }).click();

    await page.getByRole("checkbox", { name: /^Basket/u }).check();

    await expect(page.getByText("75 of 175 flags")).toBeVisible();

    expect(await heightOf(page)).toBeLessThan(before * 0.75);
  });

  test.describe("in a high window", () => {
    test.use({ viewport: { height: 8000, width: 1280 } });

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
      await page.keyboard.press(nextKey(browserName));

      await expect(linkTo(page, "Part 120")).toBeFocused({ timeout: atOnce });
    }).toPass({ intervals: [0], timeout: longEnough });
  });
});
