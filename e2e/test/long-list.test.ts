import { owner, password } from "@louver/worker/test-app";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import * as Redacted from "effect/Redacted";

import { test } from "./setup/app.ts";

const linkIn = (page: Page) => (name: string) =>
  page.getByRole("link", { exact: true, name });

test.beforeEach(async ({ installation, page }) => {
  await installation.addShop(150);

  await page.request.post("/louver/auth/sign-in/email", {
    data: { email: owner.email, password: Redacted.value(password) },
    headers: { origin: installation.address },
  });

  await page.goto("/projects/kiosk/flags");

  await expect(page.getByText("175 flags", { exact: true })).toBeVisible();
});

test("a user scrolls through a long list, and comes back to the same place", async ({
  page,
}) => {
  const link = linkIn(page);

  const readScroll = async () => await page.evaluate(() => Math.round(scrollY));

  const scrollDown = async (top: number) => {
    await page.evaluate((height) => {
      scrollTo({ behavior: "instant", top: height });
    }, top);
  };

  await test.step("reach the last flag", async () => {
    await expect(link("Part 1")).toBeHidden();

    await scrollDown(10_000);

    await expect(link("Part 1")).toBeInViewport();
  });

  await test.step("find the place again after Back and after a reload", async () => {
    await scrollDown(5000);

    await expect(link("Part 40")).toBeInViewport();

    const place = await readScroll();

    await link("Part 40").click();

    await expect(page.getByRole("heading", { name: "Part 40" })).toBeVisible();

    await page.goBack();

    await expect(link("Part 40")).toBeInViewport();

    expect(await readScroll()).toBe(place);

    await page.reload();

    await expect(link("Part 40")).toBeInViewport();

    expect(await readScroll()).toBe(place);
  });
});

test("the keyboard goes on past the first part of a long list", async ({
  browserName,
  page,
}) => {
  const link = linkIn(page);
  const isSafari = browserName === "webkit" && process.platform === "darwin";
  const toNextLink = isSafari ? "Alt+Tab" : "Tab";

  await expect(link("Part 125")).toBeHidden();

  await link("Part 140").focus();

  await expect(async () => {
    await page.keyboard.press(toNextLink);

    await expect(link("Part 125")).toBeFocused({ timeout: 1 });
  }).toPass({ intervals: [0] });
});
