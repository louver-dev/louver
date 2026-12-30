import { owner } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { enterPassword, shopTest as test } from "../setup/shop.ts";

const segments = "/projects/kiosk/segments";
const signInCall = "**/louver/auth/sign-in/email";

const enterWrongPassword = async (page: Page) => {
  const field = page.getByLabel("Password", { exact: true });

  await page.getByLabel("Email").fill(owner.email);

  await field.fill("a wrong password");

  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "The email or the password is wrong."
  );

  await expect(field).toBeFocused();

  await expect(page.getByLabel("Email")).toHaveValue(owner.email);
};

const openSlowly = async (page: Page) => {
  await page.evaluate(async () => {
    const styles = new CSSStyleSheet();

    await styles.replace(
      ".entrance-paper { transition-duration: 1min !important }"
    );

    document.adoptedStyleSheets = [styles];
  });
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

    await page.route(signInCall, async (route) => {
      const response = await route.fetch();

      await page.context().clearCookies();

      await route.fulfill({
        body: await response.body(),
        contentType: "application/json",
      });
    });

    await page.goto(`/sign-in?next=${segments}`);

    await openSlowly(page);

    await enterPassword(page);

    await expect(
      page.getByText(
        "Your session is over. Sign in again to go on where you stopped."
      )
    ).toBeVisible();

    await page.unroute(signInCall);

    await enterPassword(page);

    await expect(page).toHaveURL(segments);

    await expect(
      page.getByRole("heading", { level: 1, name: "Segments" })
    ).toBeFocused();
  });
});
