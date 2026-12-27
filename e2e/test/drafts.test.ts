import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

import { holdCode } from "./setup/late-code.ts";
import { shopTest as test } from "./setup/shop.ts";

const flag = "/projects/kiosk/flags/new-checkout?env=production";

type Tab = Pick<Page, "getByRole">;

const shareOfOn = (page: Tab) =>
  page.getByRole("textbox", { name: "Share of On in percent" });

const review = (page: Tab) => page.getByRole("button", { name: /^Review/u });

const environments = (page: Tab) =>
  page.getByRole("navigation", { name: "Environment" }).getByRole("link");

const production = (page: Tab) =>
  page.getByRole("link", { name: /^Production/u });

const withoutDraft = /^(?:(?!Draft)[\s\S])+$/u;

const rules = (page: Tab) =>
  page.getByRole("region", { includeHidden: true, name: "Rules" });

const placeOf = async (element: Pick<Locator, "evaluate">) =>
  await element.evaluate((node) => {
    const { bottom, top } = node.getBoundingClientRect();

    return { bottom: bottom + scrollY, top: top + scrollY };
  });

const makeDraft = async (page: Pick<Page, "getByRole" | "goto">) => {
  await page.goto(flag);

  await shareOfOn(page).fill("50");

  await expect(review(page)).toBeVisible();
};

test.describe("the drafts of a user", () => {
  test("a draft is there again after a reload, and the saved version never shows", async ({
    page,
    shop: _shop,
  }) => {
    await page.setViewportSize({ height: 844, width: 390 });

    await makeDraft(page);

    const loadCode = await holdCode(page);

    await page.reload({ waitUntil: "commit" });

    await expect(environments(page)).toHaveText(
      [/^Production\s+Draft/u, withoutDraft, withoutDraft],
      {
        useInnerText: true,
      }
    );

    await expect(rules(page)).toHaveCSS("visibility", "hidden");

    const before = await placeOf(production(page));

    loadCode();

    await expect(shareOfOn(page)).toHaveValue("50");

    await expect(review(page)).toBeVisible();

    expect(await placeOf(production(page))).toStrictEqual(before);
  });

  test("a flag without a draft shows before its code, while another has one", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const loadCode = await holdCode(page);

    await page.goto("/projects/kiosk/flags/new-checkout?env=staging", {
      waitUntil: "commit",
    });

    await expect(rules(page)).toBeVisible();

    loadCode();

    await shareOfOn(page).fill("50");

    await expect(environments(page)).toHaveText(
      [/^Production\s+Draft/u, /^Staging\s+Draft/u, withoutDraft],
      {
        useInnerText: true,
      }
    );
  });

  test("a draft survives a closed tab without a question, until the person signs out", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const next = await page.context().newPage();

    await page.close({ runBeforeUnload: true });

    await next.goto(flag);

    await expect(shareOfOn(next)).toHaveValue("50");

    const kept = async () => {
      const { origins } = await next.context().storageState();

      return Arr.flatMap(origins, ({ localStorage: items }) =>
        Arr.filter(items, ({ name }) => Str.startsWith("louver:draft:")(name))
      );
    };

    await expect.poll(kept).toHaveLength(1);

    await next.goto("/profile");

    await next
      .getByRole("region", { name: "Sign out" })
      .getByRole("button", { name: "Sign out" })
      .click();

    await next
      .getByRole("alertdialog")
      .getByRole("button", { name: "Sign out" })
      .click();

    await expect(next.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await expect.poll(kept).toHaveLength(0);
  });

  test("a draft from a closed tab goes on top of what somebody else saved since then", async ({
    colleague: other,
    page,
  }) => {
    await makeDraft(page);

    const next = await page.context().newPage();

    await page.close();

    await other.goto(flag);

    await other.getByRole("switch", { name: "The flag is on" }).click();

    await review(other).click();

    await other
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(other.getByText("Saved in Production")).toBeVisible();

    await next.goto(flag);

    await expect(shareOfOn(next)).toHaveValue("50");

    await next.getByRole("button", { name: "Put mine on top" }).click();

    await expect(shareOfOn(next)).toHaveValue("50");

    await expect(
      next.getByRole("switch", { name: "The flag is on" })
    ).not.toBeChecked();
  });

  test("the draft of a segment is there again after a reload", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/projects/kiosk/segments?env=production");

    await page
      .getByRole("button", { exact: true, name: "New segment" })
      .click();

    await page.getByLabel("Name", { exact: true }).fill("Beta testers");

    await page.keyboard.press("Enter");

    await page.getByRole("button", { exact: true, name: "Add rule" }).click();

    await page.getByRole("combobox", { name: "Attribute" }).fill("country");

    await page.getByRole("textbox", { name: "Values" }).fill("DE");

    await expect(review(page)).toBeVisible();

    await page.reload();

    await expect(
      page.getByRole("button", { name: /country is DE/u })
    ).toBeVisible();

    await review(page).click();

    await page
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(page.getByText("Saved in Production")).toBeVisible();
  });

  test("two tabs show the same draft, and one save is enough", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const other = await page.context().newPage();

    await other.goto(flag);

    await expect(shareOfOn(other)).toHaveValue("50");

    await other.getByRole("switch", { name: "The flag is on" }).click();

    await expect(
      page.getByRole("switch", { name: "The flag is on" })
    ).not.toBeChecked();

    await review(page).click();

    await page
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(review(other)).toBeHidden();

    await expect(shareOfOn(other)).toHaveValue("50");

    await expect(
      other.getByRole("switch", { name: "The flag is on" })
    ).not.toBeChecked();
  });

  test("a full storage asks before a draft is lost", async ({
    page,
    shop: _shop,
  }) => {
    await page.evaluate(() => {
      const decoder = new TextDecoder();
      let size = 2 ** 24;

      while (size >= 1) {
        try {
          localStorage.setItem(
            `filler-${localStorage.length}`,
            decoder.decode(new Uint8Array(size))
          );
        } catch {
          size /= 2;
        }
      }
    });

    await makeDraft(page);

    const question = page.waitForEvent("dialog");

    await page.close({ runBeforeUnload: true });

    const dialog = await question;

    await dialog.accept();

    expect(dialog.type()).toBe("beforeunload");
  });
});
