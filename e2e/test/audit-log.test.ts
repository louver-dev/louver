import { expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import * as Str from "effect/String";

import { reload } from "#test/setup/late-code.ts";
import { nextKey } from "#test/setup/next-key.ts";
import {
  callOf,
  calls,
  enterPassword,
  shopTest as test,
} from "#test/setup/shop.ts";

type Tab = Pick<Page, "evaluate" | "getByRole">;

const changeIn = (tab: Tab) =>
  tab
    .getByRole("listitem")
    .filter({ hasText: "First Owner created the segment Press." });

const openOldChange = async (
  page: Pick<Page, "evaluate" | "getByRole" | "goto">
) => {
  await page.goto("/projects/kiosk/audit-log");

  await page.getByRole("button", { name: "Show older" }).click();

  await changeIn(page).getByRole("link", { name: /:\d\d/u }).click();
};

const focusedRegion = (tab: Tab) =>
  tab.evaluate(
    () => document.activeElement?.closest("section")?.ariaLabel ?? ""
  );

test.describe("the audit log", () => {
  test("a user finds who changed a flag, and opens the change", async ({
    page,
    shop: _shop,
  }) => {
    const flag = "Advice for the right size";

    const change = page
      .getByRole("listitem")
      .filter({ hasText: `changed the rules of ${flag} in Production.` });

    await page.goto("/projects/kiosk/flags/size-advisor?env=production");

    await page.getByRole("switch", { name: "The flag is on" }).click();

    await page.getByRole("button", { name: /^Review/u }).click();

    await page
      .getByRole("button", { exact: true, name: "Save in Production" })
      .click();

    await expect(page.getByText("Saved in Production")).toBeVisible();

    await page.getByRole("link", { exact: true, name: "Audit log" }).click();

    await expect(
      page.getByRole("heading", { exact: true, name: "Audit log" })
    ).toBeVisible();

    await expect(change).toContainText("First Owner");

    await change.getByRole("link", { name: flag }).click();

    await expect(page).toHaveURL(
      "/projects/kiosk/flags/size-advisor?env=production&revision=1&view=history"
    );

    await expect(
      page.getByRole("heading", { name: "Version 1" })
    ).toBeFocused();
  });

  test("a copied link to an old change leads there after the sign-in, a reload and Back", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    await openOldChange(page);

    await page.waitForURL(/\/audit-log\?entry=/u);

    await expect(changeIn(page)).toBeFocused();

    const address = page.url();

    await reload(page);

    await page.goBack();

    await expect.poll(() => focusedRegion(page)).toBe("Changes");

    await visitor.goto(address);

    await enterPassword(visitor);

    await expect(changeIn(visitor)).toBeFocused();

    await visitor
      .getByRole("link", { name: "Show the newest changes" })
      .press("Enter");

    await expect.poll(() => focusedRegion(visitor)).toBe("Changes");

    await visitor.goBack();

    await expect(changeIn(visitor)).toBeFocused();
  });

  test("a user picks two people with the keyboard, one after the other", async ({
    browserName,
    page,
    shop: _shop,
  }) => {
    const menu = page.getByRole("dialog", { name: "Person" });
    const search = menu.getByRole("searchbox");

    await page.goto("/projects/kiosk/audit-log");

    await page.getByRole("button", { name: "Person" }).click();

    const pickFirst = async (name: string) => {
      await search.fill(name);

      await expect(menu.getByRole("list")).toHaveText(
        new RegExp(`^${name}`, "u")
      );

      await search.press(nextKey(browserName));

      await page.keyboard.press("Space");

      await expect(menu.getByRole("checkbox", { name })).toBeChecked();
    };

    await pickFirst("Lena Hartwig");

    await pickFirst("First Owner");

    await search.fill("");

    await expect(menu.getByRole("checkbox", { checked: true })).toHaveCount(2);
  });

  test("an owner changes how long sign-ins stay, and finds it again after a reload", async ({
    page,
    shop: _shop,
  }) => {
    const opener = page.getByRole("button", { name: "How long entries stay" });
    const signIns = page.getByRole("combobox", { name: "Sign-ins" });

    await page.goto("/audit-log");

    await opener.click();

    await signIns.selectOption("1 year");

    await page.getByRole("button", { exact: true, name: "Save" }).click();

    await expect(opener).toBeFocused();

    await reload(page);

    await expect(page.getByRole("region", { name: "Changes" })).toContainText(
      "changed how long entries stay. Sign-ins: 1 year, all others: forever."
    );

    await opener.click();

    await expect(signIns).toHaveValue("365 days");
  });

  test.describe("in a small window", () => {
    test.use({ viewport: { height: 800, width: 640 } });

    test("a user who presses Tab before the server has answered sets no other filter", async ({
      browserName,
      page,
      shop: _shop,
    }) => {
      const answer = Promise.withResolvers<undefined>();
      const sheet = page.getByRole("dialog", { name: "Filter" });
      const owner = sheet.getByRole("checkbox", { name: "First Owner" });
      const search = sheet.getByRole("searchbox", { name: "Search Person" });

      await page.goto("/projects/kiosk/audit-log");

      await page.getByRole("button", { name: "Filter" }).click();

      await expect(owner).toBeVisible();

      await page.route(calls, async (route) => {
        if (Str.includes("users.find")(callOf(route))) {
          await answer.promise;
        }

        await route.continue();
      });

      await search.fill("zebra");

      await expect(sheet.getByText("Loading")).toBeVisible();

      await search.press(nextKey(browserName));

      await page.keyboard.press("Space");

      await expect(sheet.getByRole("checkbox", { checked: true })).toHaveCount(
        0
      );

      await expect(sheet.getByText("Loading")).toBeFocused();

      answer.resolve(undefined);

      await expect(sheet.getByText("Nothing found")).toBeFocused();
    });
  });

  test.describe("on a tablet", () => {
    test.use({ hasTouch: true });

    test("a filter stays open when the linked change arrives", async ({
      page,
      shop: _shop,
    }) => {
      const arrival = Promise.withResolvers<Route>();
      const filter = page.getByRole("dialog", { name: "About" });

      await openOldChange(page);

      await page
        .getByRole("link", { name: "Show the newest changes" })
        .press("Enter");

      await focusedRegion(page);

      await reload(page);

      await page.route(calls, async (route) => {
        if (Str.includes('"from"')(callOf(route))) {
          arrival.resolve(route);
        } else {
          await route.continue();
        }
      });

      await page.goBack();

      await page.getByRole("button", { name: "About" }).tap();

      await expect(filter).toBeFocused();

      const route = await arrival.promise;

      await route.continue();

      await expect(changeIn(page)).toBeVisible();

      await expect(filter).toBeFocused();
    });
  });
});
