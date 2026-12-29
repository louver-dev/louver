import { expect } from "@playwright/test";

import { flagsCode, holdCode, markStart } from "../setup/late-code.ts";
import { shopTest as test } from "../setup/shop.ts";

test.describe("a click before the code of the page works", () => {
  test("a click before the code is there is not lost", async ({
    page,
    shop: _shop,
  }) => {
    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "Dark view" }).click();

    loadCode();

    await expect(page.getByRole("document")).toHaveAttribute(
      "data-theme",
      "dark"
    );
  });

  test("a menu opens that a person chose before the code is there", async ({
    page,
    shop: _shop,
  }) => {
    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "First Owner" }).click();

    loadCode();

    await expect(
      page.getByRole("menuitem", { name: "Sign out" })
    ).toBeVisible();
  });

  test("the navigation works while the code of the page hangs, and a click counts once", async ({
    page,
    shop: _shop,
  }) => {
    await markStart(page);

    const loadCode = await holdCode(page, flagsCode);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "Dark view" }).click();

    await expect(page.getByRole("document")).toHaveAttribute(
      "data-theme",
      "dark"
    );

    loadCode();

    await expect(page.getByRole("document")).toContainClass("started");

    await expect(page.getByRole("document")).toHaveAttribute(
      "data-theme",
      "dark"
    );
  });

  test("a click counts whose press was before the start and whose release was after it", async ({
    page,
    shop: _shop,
  }) => {
    await markStart(page);

    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "First Owner" }).hover();

    await page.mouse.down();

    loadCode();

    await expect(page.getByRole("document")).toContainClass("started");

    await page.mouse.up();

    await expect(
      page.getByRole("menuitem", { name: "Sign out" })
    ).toBeVisible();
  });

  test("a page that a person scrolled before the start stays where it is", async ({
    page,
    shop: _shop,
  }) => {
    await markStart(page);

    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "Dark view" }).waitFor();

    await page.waitForFunction(() => document.styleSheets.length > 0);

    await page.evaluate(() => {
      scrollTo({ behavior: "instant", top: 200 });
    });

    loadCode();

    await expect(page.getByRole("document")).toContainClass("started");

    expect(await page.evaluate(() => scrollY)).toBe(200);
  });

  test("an early click is forgotten when the person clicks somewhere else", async ({
    page,
    shop: _shop,
  }) => {
    await markStart(page);

    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

    await page.getByRole("button", { name: "Dark view" }).click();

    await page.mouse.click(1, 1);

    loadCode();

    await expect(page.getByRole("document")).toContainClass("started");

    await expect(page.getByRole("button", { name: "Dark view" })).toBeVisible();
  });
});
