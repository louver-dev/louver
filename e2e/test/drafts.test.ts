import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

import { holdCode } from "#test/setup/late-code.ts";
import {
  callOf,
  calls,
  enterPassword,
  escapeQuestion,
  shopTest as test,
} from "#test/setup/shop.ts";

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

  test("a link to a version leads there while the browser has a draft", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    await page.goto(`${flag}&view=history&revision=1`);

    await expect(
      page.getByRole("heading", { name: "Version 1" })
    ).toBeFocused();

    await expect(review(page)).toBeVisible();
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

  test("a draft is still there after the server deleted the session", async ({
    installation: { address },
    page,
    playwright,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const sameSession = await playwright.request.newContext({
      extraHTTPHeaders: { origin: address },
      storageState: await page.context().storageState(),
    });

    await sameSession.post(`${address}/louver/auth/sign-out`, { data: {} });

    await page.reload();

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await enterPassword(page);

    await expect(page).toHaveURL(flag);

    await expect(shareOfOn(page)).toHaveValue("50");
  });

  test("a person thinks again about signing out", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const account = page.getByRole("button", { name: "First Owner" });

    await escapeQuestion(page, { item: "Sign out", menu: account });

    await expect(account).toBeFocused();
  });

  test("a person thinks again about signing out on a phone", async ({
    page,
    shop: _shop,
  }) => {
    await page.setViewportSize({ height: 844, width: 390 });

    await makeDraft(page);

    await page.getByRole("button", { name: "Menu" }).click();

    const account = page.getByRole("button", { name: "First Owner" });

    await escapeQuestion(page, { item: "Sign out", menu: account });

    await expect(account).toBeFocused();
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

    const reload = page.evaluate(() => {
      location.reload();
    });

    const dialog = await question;

    expect(dialog.type()).toBe("beforeunload");

    await dialog.dismiss();

    await reload;

    await expect(shareOfOn(page)).toHaveValue("50");
  });
});

const shareOf = (page: Tab, variant: string) =>
  page.getByRole("textbox", { name: `Share of ${variant} in percent` });

const saveSlowly = async (
  page: Pick<Page, "getByRole" | "goto" | "keyboard" | "route">
) => {
  const answer = Promise.withResolvers<undefined>();
  const isSaving = Promise.withResolvers<undefined>();

  await page.route(calls, async (route) => {
    if (Str.includes("flags.saveConfig")(callOf(route))) {
      isSaving.resolve(undefined);

      await answer.promise;
    }

    await route.continue();
  });

  await page.goto("/projects/kiosk/flags/search-ranking?env=production");

  await shareOf(page, "hybrid").fill("20");

  await review(page).click();

  await page
    .getByRole("button", { exact: true, name: "Save in Production" })
    .click();

  await isSaving.promise;

  await page.keyboard.press("Escape");

  return () => {
    answer.resolve(undefined);
  };
};

test.describe("a save that takes long", () => {
  test("a share that goes up while the server still saves takes nothing from its saved users", async ({
    page,
    shop: _shop,
  }) => {
    const finishSave = await saveSlowly(page);

    await shareOf(page, "hybrid").fill("20.1");

    await expect(shareOf(page, "semantic")).toHaveValue("30.8");

    finishSave();

    await expect(shareOf(page, "semantic")).toHaveValue("31");

    await expect(shareOf(page, "hybrid")).toHaveValue("20.1");

    await expect(shareOf(page, "classic")).toHaveValue("48.9");
  });

  test("a person who just typed a decimal point can type on when the save is over", async ({
    page,
    shop: _shop,
  }) => {
    const finishSave = await saveSlowly(page);

    await shareOf(page, "hybrid").fill("20.");

    finishSave();

    await expect(page.getByText("Saved in Production")).toBeVisible();

    await page.keyboard.press("5");

    await expect(shareOf(page, "hybrid")).toHaveValue("20.5");
  });
});
