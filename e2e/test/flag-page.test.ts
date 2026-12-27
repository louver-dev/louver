import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Str from "effect/String";

import { shopTest as test } from "./setup/shop.ts";

type Tab = Pick<Page, "getByRole" | "getByText">;

const flag = "/projects/kiosk/flags/new-checkout?env=production";

const button = (page: Tab, name: string) =>
  page.getByRole("button", { exact: true, name });

const shareOfOn = (page: Tab) =>
  page.getByRole("textbox", { name: "Share of On in percent" });

const isOn = (page: Tab) =>
  page.getByRole("switch", { name: "The flag is on" });

const review = (page: Tab) => page.getByRole("button", { name: /^Review/u });

const save = async (page: Tab) => {
  await review(page).click();

  await button(page, "Save in Production").click();

  await expect(page.getByText("Saved in Production")).toBeVisible();
};

const linkTo = (page: Tab, name: string) =>
  page.getByRole("link", { exact: true, name });

const openLive = async (page: Page, address: string) => {
  const isAlive = page.waitForRequest("**/louver/live/");

  await page.goto(address);

  await isAlive;
};

test.describe("the page of a flag", () => {
  test("a user adds a rule with the keyboard, and sees why somebody gets the variant", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(flag);

    await button(page, "Add rule").click();

    await page.getByLabel("Attribute", { exact: true }).fill("plan");

    await page.getByLabel("Values", { exact: true }).fill("pro, team");

    await expect(
      page.getByRole("button", { name: /^plan is pro or team/u })
    ).toBeVisible();

    await button(page, "Move rule 2").focus();

    await page.keyboard.press("Enter");

    await page.keyboard.press("ArrowUp");

    await page.keyboard.press("Enter");

    await expect(button(page, "Move rule 1")).toBeFocused();

    await save(page);

    await page.getByRole("textbox", { name: "Person" }).fill("ada");

    await page.getByLabel("plan", { exact: true }).fill("team");

    await button(page, "Check").click();

    await expect(
      page.getByText("Rule 1 fits: plan is pro or team.")
    ).toBeVisible();
  });

  test("the focus stays near while a user adds an exception with the keyboard", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(flag);

    await button(page, "Add exception").press("Enter");

    const form = page.getByRole("form", { name: "Add exception" });
    const keys = form.getByLabel("Keys", { exact: true });
    const kind = form.getByRole("combobox", { exact: true, name: "Kind" });

    await kind.fill("");

    await keys.fill("zoe");

    await keys.press("Enter");

    await expect(kind).toBeFocused();

    await kind.fill("user");

    await keys.press("Enter");

    await expect(button(page, "Add exception")).toBeFocused();

    await save(page);

    await expect(button(page, "Person is mira or zoe")).toBeVisible();
  });

  test("a user finds the draft again after a look at the list", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(flag);

    await shareOfOn(page).fill("50");

    await page
      .getByRole("main")
      .getByRole("link", { exact: true, name: "Flags" })
      .click();

    await expect(page.getByText("25 flags")).toBeVisible();

    await page.goBack();

    await expect(review(page)).toBeVisible();

    await expect(shareOfOn(page)).toHaveValue("50");
  });

  test("the links to the parts of a flag keep the focus", async ({
    page,
    shop: _shop,
  }) => {
    const first = linkTo(page, "Variants");
    const second = linkTo(page, "Rules");

    await openLive(page, flag);

    await first.press("Enter");

    await expect(first).toHaveAttribute("aria-current", "true");

    await expect(first).toBeFocused();

    await second.press("Enter");

    await expect(second).toHaveAttribute("aria-current", "true");

    await expect(second).toBeFocused();
  });

  test("the links to the environments of the list keep the focus", async ({
    page,
    shop: _shop,
  }) => {
    const first = linkTo(page, "Staging");
    const second = linkTo(page, "Production");

    await openLive(page, "/projects/kiosk/flags");

    await first.press("Enter");

    await expect(first).toHaveAttribute("aria-current", "true");

    await expect(first).toBeFocused();

    await second.press("Enter");

    await expect(second).toHaveAttribute("aria-current", "true");

    await expect(second).toBeFocused();
  });

  test("two browsers change the same flag, and no change is lost", async ({
    colleague: other,
    page,
  }) => {
    await page.goto(flag);

    await other.goto(flag);

    await shareOfOn(page).fill("50");

    await isOn(other).click();

    await save(other);

    await expect(
      page.getByText("In the meantime, First Owner saved a change")
    ).toBeVisible();

    await expect(shareOfOn(page)).toHaveValue("50");

    await button(page, "Put mine on top").click();

    await save(page);

    await expect(isOn(page)).not.toBeChecked();

    await expect(shareOfOn(other)).toHaveValue("50");
  });

  test("a long name without a space fits on a phone", async ({
    page,
    shop: _shop,
  }) => {
    const name = Str.repeat("Wolfeschlegelsteinhausenbergerdorff", 2);

    await page.goto("/profile");

    await page.getByLabel("Name", { exact: true }).fill(name);

    await button(page, "Save name").click();

    await expect(page.getByText("Name saved.")).toBeVisible();

    await page.goto("/projects/kiosk/settings");

    await page.getByRole("button", { name: "Actions for Staging" }).click();

    await page.getByRole("menuitem", { name: "Rename" }).click();

    await page.getByRole("textbox", { name: "Name" }).fill(name);

    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("button", { name: `Actions for ${name}` })
    ).toBeVisible();

    await page.setViewportSize({ height: 844, width: 390 });

    await page.goto(flag);

    await expect(page.getByText(`by ${name}`)).toBeVisible();

    const source = page.getByRole("group", { name: "Take over from" });

    await button(source, name).click();

    await button(source, name).click();

    await expect(
      source.getByRole("status").filter({ hasText: name })
    ).toBeVisible();

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(390);
  });
});
