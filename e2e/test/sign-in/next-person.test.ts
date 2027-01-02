import { owner } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Arr from "effect/Array";

import { keptByBrowser, readHistory } from "#test/setup/history.ts";
import { markStart, waitForStart } from "#test/setup/late-code.ts";
import { inviteNora, signInAsNora, startAsNora } from "#test/setup/nora.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const saveException = async (page: Page) => {
  await page.goto(`${flagPath}?env=production`);

  await page.getByRole("button", { name: "Add exception" }).click();

  const newKeys = page.getByLabel("Keys", { exact: true });

  await newKeys.fill("secret-customer");

  await newKeys.press("Enter");

  await page.getByRole("button", { name: /^Review/u }).click();

  await page
    .getByRole("button", { exact: true, name: "Save in Production" })
    .click();

  await expect(page.getByText("Saved in Production")).toBeVisible();
};

const visited = ["Segments", "Audit log", "Settings", "Users"];

const openEach = async (page: Page, [next, ...others]: readonly string[]) => {
  if (next !== undefined) {
    await page.getByRole("link", { exact: true, name: next }).click();

    await expect(
      page.getByRole("heading", { exact: true, name: next })
    ).toBeVisible();

    await openEach(page, others);
  }
};

const flagPath = "/projects/kiosk/flags/new-checkout";

const goBackToFlag = async (
  page: Page,
  most = 10
): Promise<{
  readonly entries: readonly string[];
  readonly kept: string;
  readonly paths: readonly string[];
}> => {
  if (most === 0 || new URL(page.url()).pathname === flagPath) {
    return { entries: [], kept: "", paths: [] };
  }

  await page.goBack();

  await waitForStart(page);

  const entry = await readHistory(page);

  const kept = await keptByBrowser(page);

  const { pathname } = new URL(page.url());

  const earlier = await goBackToFlag(page, most - 1);

  return {
    entries: [entry, ...earlier.entries],
    kept: kept + earlier.kept,
    paths: [pathname, ...earlier.paths],
  };
};

const signOut = async (page: Page) => {
  await page.getByRole("button", { name: owner.name }).click();

  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page).toHaveURL(/\/sign-in/u);
};

test.describe("the page before in an open tab", () => {
  test("still has what a person typed there", async ({ page, shop: _shop }) => {
    await page.goto(`${flagPath}?env=production`);

    const person = page.getByRole("textbox", { name: "Person" });

    await person.fill("ada");

    await openEach(page, ["Segments"]);

    await page.goBack();

    await expect(person).toHaveValue("ada");
  });
});

test.describe("the next person in a tab", () => {
  test("finds nothing of the one before", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    await markStart(page);

    const link = await inviteNora(page);

    await startAsNora(visitor, link);

    await saveException(page);

    await openEach(page, visited);

    await signOut(page);

    await signInAsNora(page);

    await expect(page.getByRole("button", { name: "Nora Lind" })).toBeVisible();

    const { entries, kept, paths } = await goBackToFlag(page);

    await expect(
      page.getByRole("heading", { name: "This page does not exist" })
    ).toBeVisible();

    expect(paths).toStrictEqual([
      "/users",
      "/projects/kiosk/settings",
      "/projects/kiosk/audit-log",
      "/projects/kiosk/segments",
      flagPath,
    ]);

    expect(entries).toStrictEqual(
      Arr.map(paths, () => expect.stringContaining("index"))
    );

    expect(Arr.join([kept, ...entries], " ")).not.toMatch(
      /secret-customer|First Owner|owner@example/u
    );
  });
});
