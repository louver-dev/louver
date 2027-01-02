import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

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

const save = async (page: Tab) => {
  await review(page).click();

  await page
    .getByRole("button", { exact: true, name: "Save in Production" })
    .click();
};

const makeDraft = async (page: Pick<Page, "getByRole" | "goto">) => {
  await page.goto(flag);

  await shareOfOn(page).fill("50");

  await expect(review(page)).toBeVisible();
};

const questionAt = async (
  page: Pick<Page, "waitForEvent">,
  leave: () => Promise<void>
) => {
  const asked = page.waitForEvent("dialog");
  const left = leave();

  const question = await asked;

  await question.dismiss();

  await left;

  return question.type();
};

const questionsAt = (page: Pick<Page, "on">) => {
  const questions: string[] = [];

  page.on("dialog", async (question) => {
    questions.push(question.type());

    await question.accept();
  });

  return questions;
};

const encode = Schema.encodePromise(Schema.fromJsonString(Schema.Unknown));

const keptByBrowser = async (page: Pick<Page, "context" | "evaluate">) => {
  const inTab = await page.evaluate(async () => {
    const lastPage: unknown = history.state;

    const items = Array.from(
      { length: sessionStorage.length },
      (_item, index) => sessionStorage.getItem(sessionStorage.key(index) ?? "")
    );

    return [lastPage, items, await caches.keys()];
  });

  const shared = await page.context().storageState({ indexedDB: true });

  return await encode([inTab, shared]);
};

test.describe("the drafts of a user", () => {
  test("no browser storage and no request has a key that is not saved", async ({
    page,
    shop: _shop,
  }) => {
    const sent: string[] = [];

    page.on("request", (request) => {
      if (/secret-/u.test(request.url() + (request.postData() ?? ""))) {
        sent.push(request.url());
      }
    });

    await page.goto(flag);

    await page.getByRole("button", { exact: true, name: "Add rule" }).click();

    await page.getByLabel("Attribute", { exact: true }).fill("email");

    await page
      .getByLabel("Values", { exact: true })
      .fill("secret-rule@example.com");

    await page.getByRole("button", { name: "Add exception" }).click();

    const newKeys = page.getByLabel("Keys", { exact: true });

    await newKeys.fill("secret-saved-in-draft");

    await newKeys.press("Enter");

    await page.getByRole("button", { name: /secret-saved-in-draft/u }).click();

    await page.getByRole("button", { name: "Add exception" }).click();

    await newKeys.fill("secret-exception");

    await page.getByLabel("Person", { exact: true }).fill("checked-person");

    await page.getByRole("button", { exact: true, name: "Check" }).click();

    await expect(
      page.getByText("checked-person", { exact: false })
    ).toBeVisible();

    await page.getByRole("link", { exact: true, name: "Segments" }).click();

    await page.waitForURL(/\/segments/u);

    const keptOnNextPage = await keptByBrowser(page);

    await page.goBack();

    await expect(newKeys).toHaveValue("secret-exception");

    await expect(
      page.getByRole("button", { name: /^email is secret-rule/u })
    ).toBeVisible();

    expect(keptOnNextPage + (await keptByBrowser(page))).not.toMatch(
      /secret-|checked-/u
    );

    expect(sent).toStrictEqual([]);
  });

  test("the browser asks before a reload and before the tab closes, as long as there is a draft", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const reload = async () => {
      await page.evaluate(() => {
        location.reload();
      });
    };

    const close = async () => {
      await page.close({ runBeforeUnload: true });
    };

    const asked = [
      await questionAt(page, reload),
      await questionAt(page, close),
    ];

    expect(asked).toStrictEqual(["beforeunload", "beforeunload"]);

    await expect(shareOfOn(page)).toHaveValue("50");

    await save(page);

    await expect(page.getByText("Saved in Production")).toBeVisible();

    const questions = questionsAt(page);

    await close();

    await expect.poll(() => page.isClosed()).toBe(true);

    expect(questions).toStrictEqual([]);
  });

  test("a person signs out after one question, and the draft is gone", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const questions = questionsAt(page);

    await page.getByRole("button", { name: "First Owner" }).click();

    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Sign out and lose drafts" })
      .click();

    await enterPassword(page);

    await expect(page).toHaveURL(/\/projects/u);

    await page.goto(flag);

    await expect(shareOfOn(page)).not.toHaveValue("50");

    expect(questions).toStrictEqual([]);
  });

  test("a draft is still there in the same tab after the session ended", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    await page.context().clearCookies();

    await save(page);

    await expect(page.getByText("Your session is over.")).toBeVisible();

    await enterPassword(page);

    await expect(shareOfOn(page)).toHaveValue("50");

    await save(page);

    await expect(page.getByText("Saved in Production")).toBeVisible();
  });

  test("two tabs change the same share, and the second one is asked", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const other = await page.context().newPage();

    await other.goto(flag);

    await expect(shareOfOn(other)).not.toHaveValue("50");

    await shareOfOn(other).fill("70");

    await save(page);

    await expect(
      other.getByText("In the meantime, First Owner saved a change")
    ).toBeVisible();

    await expect(shareOfOn(other)).toHaveValue("70");

    await other.getByRole("button", { name: "Put mine on top" }).click();

    await save(other);

    await expect(other.getByText("Saved in Production")).toBeVisible();

    await expect(shareOfOn(page)).toHaveValue("70");
  });

  test("a person thinks again about signing out", async ({
    page,
    shop: _shop,
  }) => {
    await makeDraft(page);

    const account = page.getByRole("button", { name: "First Owner" });

    await escapeQuestion(page, { item: "Sign out", menu: account });

    await expect(account).toBeFocused();

    await expect(shareOfOn(page)).toHaveValue("50");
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

    await page.keyboard.press("Escape");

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

  await save(page);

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
