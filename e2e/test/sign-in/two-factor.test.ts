import { password } from "@louver/worker/test-app";
import { readCode } from "@louver/worker/test-authenticator";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { readTraces } from "#test/setup/history.ts";
import { enterPassword, shopTest as test } from "#test/setup/shop.ts";

const passphrase = Redacted.value(password);

const signOut = async (page: Page) => {
  await page.goto("/profile");

  await page
    .getByRole("region", { name: "Sign out" })
    .getByRole("button", { name: "Sign out" })
    .click();

  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
};

const turnOn = async (page: Page) => {
  await page.goto("/profile");

  const dialog = page.getByRole("dialog");

  await page.getByRole("button", { name: "Turn on" }).click();

  await expect(dialog.getByLabel("Current password")).toBeFocused();

  await dialog.getByLabel("Current password").fill(passphrase);

  await dialog.getByRole("button", { name: "Continue" }).click();

  await expect(dialog.getByRole("img", { name: "QR code" })).toBeVisible();

  await expect(dialog.getByLabel("Code from the app")).toBeFocused();

  const secret = await dialog
    .getByRole("textbox", { name: "Key" })
    .inputValue();

  const code = async () => await Effect.runPromise(readCode(secret));

  await dialog.getByLabel("Code from the app").fill(await code());

  await dialog.getByRole("button", { name: "Turn on" }).click();

  await expect(dialog.getByRole("button", { name: "Copy" })).toBeFocused();

  const lines = await dialog.getByLabel("Backup codes").inputValue();

  await dialog.getByRole("button", { name: "Done" }).click();

  await expect(page.getByRole("button", { name: "Turn off" })).toBeFocused();

  return { backupCodes: Str.split(lines, "\n"), code, secret };
};

test.describe("the sign-in with a second factor", () => {
  test("a sign-in needs the code of the app, until the browser is remembered", async ({
    page,
    shop: _shop,
  }) => {
    const { code } = await turnOn(page);

    const flags = page.getByRole("heading", { exact: true, name: "Flags" });

    await test.step("sign in with the code", async () => {
      await signOut(page);

      await enterPassword(page);

      const field = page.getByLabel("Code from the app");

      await expect(field).toBeFocused();

      await field.fill("000000");

      await page.getByRole("button", { name: "Sign in" }).click();

      await expect(page.getByText("Wrong code.")).toBeVisible();

      await expect(field).toBeFocused();

      await field.fill(await code());

      await page.getByLabel("Remember this browser").check();

      await page.getByRole("button", { name: "Sign in" }).click();

      await expect(flags).toBeVisible();
    });

    await test.step("sign in without a code", async () => {
      await signOut(page);

      await enterPassword(page);

      await expect(flags).toBeVisible();
    });
  });

  test("a user who took too long for the code starts again at the password", async ({
    page,
    shop: _shop,
  }) => {
    await turnOn(page);

    await signOut(page);

    await enterPassword(page);

    await page.getByLabel("Code from the app").fill("000000");

    await page.context().clearCookies();

    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("This sign-in is over.")).toBeVisible();

    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  });

  test("a backup code lets the user in once without the app", async ({
    browser,
    page,
    shop: _shop,
  }) => {
    const { backupCodes, secret } = await turnOn(page);

    const [backupCode] = backupCodes;

    expect(backupCodes).toHaveLength(10);

    await test.step("leave nothing of the secrets in the page", async () => {
      const left = await readTraces(page);

      expect(left).not.toContain(secret);

      expect(left).not.toContain(backupCode);
    });

    await test.step("use the code in another browser", async () => {
      const context = await browser.newContext();

      const other = await context.newPage();

      await other.goto("/sign-in");

      await enterPassword(other);

      await other.getByRole("button", { name: "Use a backup code" }).click();

      await other.getByLabel("Backup code").fill(backupCode);

      await other.getByRole("button", { name: "Sign in" }).click();

      await expect(
        other.getByRole("heading", { exact: true, name: "Flags" })
      ).toBeVisible();

      await context.close();
    });

    await test.step("turn it off again", async () => {
      const dialog = page.getByRole("dialog");

      await page.getByRole("button", { name: "Turn off" }).click();

      await dialog.getByLabel("Current password").fill(passphrase);

      await dialog.getByRole("button", { name: "Turn off" }).click();

      await expect(page.getByRole("button", { name: "Turn on" })).toBeFocused();
    });
  });
});
