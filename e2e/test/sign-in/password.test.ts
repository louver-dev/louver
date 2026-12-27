import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import * as Redacted from "effect/Redacted";

import { enterPassword, shopTest as test } from "../setup/shop.ts";

const segments = "/projects/kiosk/segments";

test.describe("the sign-in with a password", () => {
  test("a user signs out, and signs in again to open a page", async ({
    page,
    shop: _shop,
  }) => {
    await page.getByRole("button", { name: owner.name }).click();

    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await expect(page).toHaveURL("/sign-in");

    await page.goto(segments);

    await expect(page).toHaveURL(/\/sign-in\?next=/u);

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

  test("a user corrects a wrong password", async ({ page, shop: _shop }) => {
    const field = page.getByLabel("Password", { exact: true });
    const signIn = page.getByRole("button", { name: "Sign in" });

    await page.context().clearCookies();

    await page.goto(`/sign-in?next=${segments}`);

    await page.getByLabel("Email").fill(owner.email);

    await field.fill("a wrong password");

    await signIn.click();

    await expect(page.getByRole("alert")).toHaveText(
      "The email or the password is wrong."
    );

    await expect(field).toBeFocused();

    await expect(page.getByLabel("Email")).toHaveValue(owner.email);

    await field.fill(Redacted.value(password));

    await signIn.click();

    await expect(page).toHaveURL(segments);
  });
});
