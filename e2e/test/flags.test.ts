import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import * as Redacted from "effect/Redacted";

import { test } from "./setup/app.ts";

const list = "/projects/kiosk/flags";

const credentials = {
  email: owner.email,
  password: Redacted.value(password),
};

test("a user finds a flag, creates one, and sees the changes of others", async ({
  browser,
  installation,
  page,
}) => {
  await installation.addShop();

  const signIn = {
    data: credentials,
    headers: { origin: installation.address },
  };

  await page.request.post("/louver/auth/sign-in/email", signIn);

  await page.goto(list);

  await expect(page.getByText("25 flags", { exact: true })).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search flags" });

  await test.step("open a flag with the keyboard alone", async () => {
    await page.keyboard.press("/");

    await expect(search).toBeFocused();

    await page.keyboard.type("apple");

    await expect(page.getByText("1 of 25 flags")).toBeVisible();

    await expect(search).toBeFocused();

    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(`${list}/apple-pay`);

    await page.goBack();

    await expect(search).toHaveValue("apple");

    await page.getByRole("button", { name: "Clear the search" }).click();

    await expect(page.getByText("25 flags", { exact: true })).toBeVisible();
  });

  await test.step("fill the width of a tablet with fewer columns", async () => {
    const desktop = page.viewportSize() ?? { height: 720, width: 1280 };

    await page.setViewportSize({ height: 900, width: 1000 });

    await expect(
      page.getByRole("columnheader", { name: "Maintainer" })
    ).toBeHidden();

    const last = await page
      .getByRole("columnheader", { name: "Last change" })
      .boundingBox();

    expect(Math.round((last?.x ?? 0) + (last?.width ?? 0))).toBe(1000);

    await page.setViewportSize(desktop);
  });

  await test.step("filter the flags, and keep the filter after a reload", async () => {
    const state = page.getByRole("button", { name: "State", exact: true });

    await state.click();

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

  await test.step("leave the form for a new flag with Escape", async () => {
    const open = page.getByRole("button", { name: "New flag" });

    await open.click();

    await expect(page.getByLabel("Name", { exact: true })).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(page.getByRole("dialog")).toBeHidden();

    await expect(open).toBeFocused();
  });

  await test.step("see at once what another user creates", async () => {
    const context = await browser.newContext({
      baseURL: installation.address,
      locale: "en-GB",
    });

    const other = await context.newPage();

    await context.request.post("/louver/auth/sign-in/email", signIn);

    await other.goto(list);

    await other.getByRole("button", { name: "New flag" }).click();

    await other.getByLabel("Name", { exact: true }).fill("Color of the button");

    await other.getByRole("radio", { name: "Own variants" }).check();

    await other.getByLabel("Name of variant 1").fill("blue");

    await other.getByLabel("Value of variant 1").fill('"#0044cc"');

    await other.getByLabel("Name of variant 2").fill("red");

    await other.getByLabel("Value of variant 2").fill("#cc2200");

    await other.getByRole("button", { name: "Create flag" }).click();

    await expect(other.getByLabel("Value of variant 2")).toBeFocused();

    await other.getByLabel("Value of variant 2").fill('"#cc2200"');

    await other.keyboard.press("Enter");

    await expect(other).toHaveURL(`${list}/color-of-the-button`);

    await expect(
      other.getByRole("heading", { name: "Color of the button" })
    ).toBeVisible();

    await expect(page.getByText("5 of 26 flags")).toBeVisible();

    await context.close();
  });

  await test.step("find the new flag on a phone", async () => {
    await page.setViewportSize({ height: 844, width: 390 });

    await page.getByRole("button", { name: /^Filter/u }).click();

    const sheet = page.getByRole("dialog", { name: "Filter and sort" });

    await sheet.getByRole("button", { name: "Reset" }).click();

    await sheet.getByRole("button", { name: "Show 26 flags" }).click();

    await expect(sheet).toBeHidden();

    await search.fill("color button");

    await expect(
      page.getByRole("link", { name: "Color of the button", exact: true })
    ).toBeVisible();

    await expect(page.getByText("1 of 26 flags")).toBeVisible();
  });
});
