import { expect } from "@playwright/test";

import { test } from "../setup/app.ts";

const email = "lena@kiosk.example";
const passphrase = "correct horse battery";

test("a new installation gets its first user and project, and keeps language and theme", async ({
  installation,
  page,
}) => {
  await test.step("set up the first user", async () => {
    await page.goto("/");

    await page
      .getByLabel("Code from the server log")
      .fill(installation.setupCode);

    await page.getByLabel("Name").fill("Lena Hofmann");

    await page.getByLabel("Email").fill(email);

    await page.getByLabel("New password").fill(passphrase);

    await page.getByRole("button", { name: "Create account" }).click();
  });

  await test.step("create the first project", async () => {
    await expect(
      page.getByRole("heading", { name: "Set up Louver" })
    ).toBeHidden();

    await expect(
      page.getByRole("heading", { name: "Create your first project" })
    ).toBeFocused();

    await page.getByLabel("Name").fill("Kiosk");

    await page.getByLabel("Key").fill("kiosk");

    await page.getByRole("button", { name: "Create project" }).click();

    await expect(page).toHaveURL("/projects/kiosk/flags");

    await expect(
      page.getByRole("heading", { name: "Flags", exact: true })
    ).toBeFocused();
  });

  await test.step("sign out", async () => {
    await expect(page.getByRole("heading", { name: "Flags" })).toBeVisible();

    await page.getByRole("button", { name: "Lena Hofmann" }).click();

    await page.getByRole("menuitem", { name: "Sign out" }).click();

    await expect(page).toHaveURL("/sign-in");

    await page.goto("/projects/kiosk/segments");

    await expect(page).toHaveURL(/\/sign-in\?next=/u);
  });

  await test.step("sign in after a wrong password", async () => {
    await page.getByLabel("Email").fill(email);

    await page.getByLabel("Password", { exact: true }).fill("a wrong password");

    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByRole("alert")).toHaveText(
      "The email or the password is wrong."
    );

    await expect(page.getByLabel("Password", { exact: true })).toBeFocused();

    await expect(page.getByLabel("Email")).toHaveValue(email);

    await page.getByLabel("Password", { exact: true }).fill(passphrase);

    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL("/projects/kiosk/segments");

    await expect(page.getByRole("heading", { name: "Segments" })).toBeFocused();

    await page.getByRole("link", { name: "Flags", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Flags" })).toBeFocused();
  });

  await test.step("keep the language and the theme after a reload", async () => {
    await page.goto("/profile");

    const choose = async (name: string) => {
      const saved = page.waitForResponse("/louver/preferences");

      await page.getByRole("button", { name, exact: true }).click();

      await saved;
    };

    await choose("Dark");

    await choose("Deutsch");

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();

    const response = await page.reload();

    const html = await response?.text();

    expect(html).toMatch(/<html[^>]* lang="de"/u);
    expect(html).toMatch(/<html[^>]* data-theme="dark"/u);

    await expect(page.getByRole("heading", { name: "Profil" })).toBeVisible();

    await expect(page.locator("body")).toHaveCSS("color-scheme", "dark");
  });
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
