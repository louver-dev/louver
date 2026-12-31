import { owner } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import {
  endSessionWhileOpening,
  enterPassword,
  shopTest as test,
} from "#test/setup/shop.ts";

const segments = "/projects/kiosk/segments";

const enterWrongPassword = async (page: Page) => {
  await enterPassword(page, "a wrong password");

  await expect(page.getByRole("alert")).toHaveText(
    "The email or the password is wrong."
  );

  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();

  await expect(page.getByLabel("Email")).toHaveValue(owner.email);
};

test.describe("the sign-in with a password", () => {
  test("a user signs out, and opens a page after correcting a wrong password", async ({
    page,
    shop: _shop,
  }) => {
    await page.getByRole("button", { name: owner.name }).click();

    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await expect(page).toHaveURL("/sign-in");

    await page.goto(segments);

    await expect(page).toHaveURL(/\/sign-in\?next=/u);

    await enterWrongPassword(page);

    await enterPassword(page);

    await expect(page).toHaveURL(segments);

    await expect(
      page.getByRole("heading", { level: 1, name: "Segments" })
    ).toBeFocused();

    await page.getByRole("link", { name: "Flags", exact: true }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Flags" })
    ).toBeFocused();
  });

  test("a user whose session ends while the next page opens can sign in again", async ({
    installation: { addShop },
    page,
  }) => {
    await addShop();

    await page.goto(`/sign-in?next=${segments}`);

    await endSessionWhileOpening(page);

    await enterPassword(page);

    await expect(
      page.getByText(
        "Your session is over. Sign in again to go on where you stopped."
      )
    ).toBeVisible();

    await expect(page.getByLabel("Email")).toBeFocused();

    await enterPassword(page);

    await expect(page).toHaveURL(segments);

    await expect(
      page.getByRole("heading", { level: 1, name: "Segments" })
    ).toBeFocused();
  });
});
