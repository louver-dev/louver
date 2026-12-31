import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Redacted from "effect/Redacted";

import { test } from "#test/setup/app.ts";
import { endSessionWhileOpening, enterPassword } from "#test/setup/shop.ts";

const setUp = async (page: Page, setupCode: string) => {
  const code = page.getByLabel("Code from the server log");

  await code.click();

  await code.fill(setupCode);

  await page.getByLabel("Name").fill("Lena Hofmann");

  await page.getByLabel("Email").fill(owner.email);

  await page.getByLabel("New password").fill(Redacted.value(password));

  await page.getByRole("button", { name: "Create account" }).click();
};

test.describe("the first visit", () => {
  test("a new installation gets its first project, and its first user, who can sign in again", async ({
    installation,
    page,
  }) => {
    await page.goto("/");

    await setUp(page, installation.setupCode);

    await expect(
      page.getByRole("heading", { name: "Create your first project" })
    ).toBeFocused();

    await expect(
      page.getByRole("heading", { name: "Set up Louver" })
    ).toBeHidden();

    await page.getByLabel("Name").fill("Kiosk");

    await page.getByLabel("Key").fill("kiosk");

    await page.getByRole("checkbox", { name: "Staging" }).uncheck();

    await page.getByRole("button", { name: "Create project" }).click();

    await expect(page).toHaveURL("/projects/kiosk/flags");

    await expect(
      page.getByRole("heading", { name: "Flags", exact: true })
    ).toBeFocused();

    await page.context().clearCookies();

    await page.goto("/projects/kiosk/settings?view=sdk-keys");

    await enterPassword(page);

    await expect(
      page.getByRole("navigation", { name: "Environment" }).getByRole("link")
    ).toHaveText(["Development", "Production"]);
  });

  test("a first user whose session ends while the next page opens can sign in", async ({
    installation,
    page,
  }) => {
    await page.goto("/");

    await endSessionWhileOpening(page);

    await setUp(page, installation.setupCode);

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();

    await enterPassword(page);

    await expect(
      page.getByRole("heading", { name: "Create your first project" })
    ).toBeFocused();
  });

  test("a person at another address of the server gets the right one", async ({
    installation: { address },
    page,
  }) => {
    const { port } = new URL(address);

    await page.goto(`http://127.0.0.1:${port}/sign-in?next=/profile`);

    await page.getByRole("link", { name: address }).click();

    await expect(page).toHaveURL(`${address}/sign-in?next=/profile`);

    await expect(page.getByLabel("Code from the server log")).toBeVisible();
  });
});
