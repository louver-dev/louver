import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

import { reload } from "#test/setup/late-code.ts";
import { shopTest as test } from "#test/setup/shop.ts";

type Tab = Pick<Page, "getByRole" | "getByText">;

const button = (page: Tab, name: string) =>
  page.getByRole("button", { exact: true, name });

const save = async (page: Tab) => {
  await page.getByRole("button", { name: /^Review/u }).click();

  await button(page, "Save in Production").click();

  await expect(page.getByText("Saved in Production")).toBeVisible();
};

const createSegment = async (page: Page) => {
  await page.goto("/projects/kiosk/segments?env=production");

  await button(page, "New segment").click();

  await page.getByLabel("Name", { exact: true }).fill("Beta testers");

  await page.keyboard.press("Enter");

  await expect(
    page.getByRole("heading", { level: 1, name: "Beta testers" })
  ).toBeFocused();

  await button(page, "Add keys").click();

  await page.getByLabel("Keys", { exact: true }).fill("ann\nbob smith\n");

  await page.keyboard.press("Enter");

  await expect(button(page, "Add keys")).toBeFocused();

  await expect(button(page, "Person is ann or bob smith")).toBeVisible();

  await button(page, "Add rule").click();

  await page.getByRole("combobox", { name: "Attribute" }).fill("country");

  await page.getByRole("textbox", { name: "Values" }).fill("DE\nAT\nCH");

  await expect(
    page.getByRole("button", { name: /country is DE, AT, or CH/u })
  ).toBeVisible();

  await save(page);
};

const longList = Arr.makeBy(300, (index) => `ann-${index}`);
const column = Arr.join(longList, "\n\n");

const copy = async (page: Page, copied: string) => {
  await page.evaluate((text) => {
    const area = document.createElement("textarea");

    area.value = text;

    document.body.append(area);

    area.focus();

    area.select();
  }, copied);

  await page.keyboard.press("ControlOrMeta+c");

  await page.evaluate(() => {
    document.activeElement?.remove();
  });
};

const openKeys = async (page: Page, copied: string) => {
  await page.goto("/projects/kiosk/flags/new-checkout?env=production");

  await expect(
    page.getByRole("heading", { level: 1, name: "New checkout" })
  ).toBeVisible();

  await copy(page, copied);

  await button(page, "Add exception").click();

  return page.getByLabel("Keys", { exact: true });
};

const pasteAndUndo = async (field: Locator) => {
  const press = async (keyboardKey: string) => {
    await field.press(keyboardKey);

    return await field.inputValue();
  };

  return [
    await press("ControlOrMeta+v"),
    await press("x"),
    await press("ControlOrMeta+z"),
    await press("ControlOrMeta+z"),
    await press("ControlOrMeta+Shift+z"),
  ];
};

const withLongList = (values: readonly string[]) =>
  Arr.map(values, Str.replace("ann\ncarl", Arr.join(longList, ", ")));

test.describe("the segments of a project", () => {
  test("a long column of keys goes in as one line, with the undo steps of a short one", async ({
    page,
    shop: _shop,
  }) => {
    const pasteAfterTyping = async (copied: string) => {
      const field = await openKeys(page, copied);

      await field.pressSequentially("bob, ");

      return await pasteAndUndo(field);
    };

    const long = await pasteAfterTyping(column);

    const short = await pasteAfterTyping("ann\ncarl");

    expect(long[1]).toBe(`bob, ${Arr.join(longList, ", ")}x`);

    expect(long).toStrictEqual(withLongList(short));
  });

  test("a long column of keys replaces the selected key", async ({
    page,
    shop: _shop,
  }) => {
    const pasteOverKey = async (copied: string) => {
      const field = await openKeys(page, copied);

      await field.pressSequentially("bob, eve, kim");

      await field.evaluate((area: HTMLTextAreaElement) => {
        area.setSelectionRange("bob, ".length, "bob, eve".length);
      });

      return await pasteAndUndo(field);
    };

    const long = await pasteOverKey(column);

    const short = await pasteOverKey("ann\ncarl");

    expect(long[1]).toBe(`bob, ${Arr.join(longList, ", ")}x, kim`);

    expect(long).toStrictEqual(withLongList(short));
  });

  test("a long column keeps its lines when a comma would change the keys", async ({
    page,
    shop: _shop,
  }) => {
    const quote = `"bob\n${column}\ncarl"`;

    const field = await openKeys(page, quote);

    await field.press("ControlOrMeta+v");

    await expect(field).toHaveValue(quote);
  });

  test("a user searches the segments, and finds the same ones after a reload and Back", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/projects/kiosk/segments?env=production");

    const search = page.getByRole("searchbox", { name: "Search segments" });

    const press = page.getByRole("link", { exact: true, name: "Press" });

    await search.click();

    await search.fill("press");

    await expect(page.getByText("1 of 3 segments")).toBeVisible();

    await reload(page);

    await expect(search).toHaveValue("press");

    await press.focus();

    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { level: 1, name: "Press" })
    ).toBeFocused();

    await page.goBack();

    await expect(page.getByText("1 of 3 segments")).toBeVisible();

    await expect(press).toBeVisible();
  });

  test("a segment from copied columns decides who gets a flag, and cannot be deleted while it does", async ({
    page,
    shop: _shop,
  }) => {
    await createSegment(page);

    await test.step("use the segment in a rule of a flag", async () => {
      await page.goto("/projects/kiosk/flags/new-checkout?env=production");

      await button(page, "Add rule for a segment").click();

      const field = page.getByRole("combobox", {
        exact: true,
        name: "Segment",
      });

      const search = page.getByRole("combobox", { name: "Search segments" });

      await page.keyboard.press("Enter");

      await search.fill("zebra");

      await expect(page.getByText("“zebra” is not in a name")).toBeVisible();

      await page.keyboard.press("Enter");

      await search.fill("beta");

      await page.keyboard.press("Enter");

      await expect(field).toHaveText("Beta testers");

      await search.waitFor({ state: "hidden" });

      await field.click();

      await expect(search).toHaveValue("");

      await page.keyboard.press("Escape");

      await save(page);

      await page.getByRole("textbox", { name: "Person" }).fill("ann");

      await button(page, "Check").click();

      await expect(
        page.getByText("Rule 2 fits: Segment is Beta testers.")
      ).toBeVisible();
    });

    await test.step("see why nobody can delete the segment now", async () => {
      await page.getByRole("link", { name: "Open Beta testers" }).click();

      await button(page, "Delete").click();

      const refusal = page.getByRole("alertdialog", {
        name: "Beta testers is still in use",
      });

      await refusal.getByRole("link", { name: "New checkout" }).click();

      await expect(
        page.getByRole("heading", { level: 1, name: "New checkout" })
      ).toBeVisible();
    });
  });
});
