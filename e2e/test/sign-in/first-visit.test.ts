import { expect } from "@playwright/test";

import { test } from "../setup/app.ts";

test.describe("the first visit", () => {
  test("a new installation gets its first user and project", async ({
    installation,
    page,
  }) => {
    await page.goto("/");

    await page
      .getByLabel("Code from the server log")
      .fill(installation.setupCode);

    await page.getByLabel("Name").fill("Lena Hofmann");

    await page.getByLabel("Email").fill("lena@kiosk.example");

    await page.getByLabel("New password").fill("correct horse battery");

    await page.getByRole("button", { name: "Create account" }).click();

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

    await page.goto("/projects/kiosk/settings?view=sdk-keys");

    await expect(
      page.getByRole("navigation", { name: "Environment" }).getByRole("link")
    ).toHaveText(["Development", "Production"]);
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
