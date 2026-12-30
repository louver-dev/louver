import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Str from "effect/String";

import { enterPassword, openLive, shopTest as test } from "./setup/shop.ts";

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

const addException = async (page: Tab) => {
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
};

test.describe("the page of a flag", () => {
  test("a user adds an exception and a rule with the keyboard, and sees why somebody gets the variant", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto(flag);

    await addException(page);

    await button(page, "Add rule").click();

    const attribute = page.getByLabel("Attribute", { exact: true });

    await page.getByRole("link", { name: /^History/u }).click();

    await page.getByRole("button", { name: /^Complete rule/u }).click();

    await expect(attribute).toBeFocused();

    await attribute.fill("plan");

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

    await expect(button(page, "Person is mira or zoe")).toBeVisible();

    await page.getByRole("textbox", { name: "Person" }).fill("ada");

    await page.getByLabel("plan", { exact: true }).fill("team");

    await button(page, "Check").click();

    await expect(
      page.getByText("Rule 1 fits: plan is pro or team.")
    ).toBeVisible();
  });

  test("the links to an environment and to a part of a flag keep the focus", async ({
    page,
    shop: _shop,
  }) => {
    const press = async (name: string) => {
      const link = page.getByRole("link", { exact: true, name });

      await link.press("Enter");

      await expect(link).toHaveAttribute("aria-current", "true");

      return link;
    };

    await openLive(page, "/projects/kiosk/flags");

    await expect(await press("Staging")).toBeFocused();

    await expect(await press("Production")).toBeFocused();

    await page.getByRole("link", { exact: true, name: "New checkout" }).click();

    await expect(page).toHaveURL(/\/flags\/new-checkout/u);

    await expect(await press("Variants")).toBeFocused();

    await expect(await press("Rules")).toBeFocused();
  });

  test("a copied link to a version leads there after the sign-in, a reload and Back", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    const first = visitor.getByRole("heading", { name: "Version 1" });

    await page.goto(flag);

    await isOn(page).click();

    await save(page);

    await visitor.goto(`${flag}&view=history&revision=1`);

    await enterPassword(visitor);

    await expect(first).toBeFocused();

    await visitor.reload();

    await expect(first).toBeFocused();

    await visitor.getByRole("link", { name: "Show the whole history" }).click();

    await expect(
      visitor.getByRole("region", { name: "History" })
    ).toBeFocused();

    await visitor.goBack();

    await expect(first).toBeFocused();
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
