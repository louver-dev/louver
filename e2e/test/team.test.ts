import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { escapeQuestion, shopTest as test } from "#test/setup/shop.ts";

const email = "nora@kiosk.example";
const passphrase = "correct horse battery";

const invite = async (page: Page) => {
  const dialog = page.getByRole("dialog");

  await page.getByRole("link", { name: "Users" }).click();

  await expect(page).toHaveURL("/users");

  await page.getByRole("button", { name: "Invite user" }).click();

  await expect(dialog.getByLabel("Name")).toBeFocused();

  await dialog.getByLabel("Name").fill("Nora Lind");

  await dialog.getByLabel("Email").fill(email);

  await dialog.getByRole("button", { name: "Create link" }).click();

  await expect(dialog.getByRole("button", { name: "Copy" })).toBeFocused();

  const link = await dialog.getByLabel("Link").inputValue();

  await dialog.getByRole("button", { name: "Done" }).click();

  return link;
};

const setPassword = async (visitor: Page, link: string) => {
  await visitor.goto(link);

  await visitor.getByLabel("New password").fill(passphrase);

  await visitor.getByRole("button", { name: "Save password" }).click();

  await visitor.getByLabel("Email").fill(email);

  await visitor.getByLabel("Password", { exact: true }).fill(passphrase);

  await visitor.getByRole("button", { name: "Sign in" }).click();
};

const addToKiosk = async (page: Page) => {
  const dialog = page.getByRole("dialog");

  await page.getByRole("link", { name: "Members of Kiosk" }).click();

  await expect(page).toHaveURL(/view=members/u);

  await page.getByRole("button", { name: "Add member" }).click();

  await dialog.getByRole("combobox", { name: "Person" }).click();

  await page.getByRole("combobox", { name: "Search people" }).fill(email);

  await page.getByRole("option", { name: "Nora Lind" }).click();

  await dialog.getByRole("radio", { name: "Editor" }).check();

  await dialog.getByRole("button", { name: "Add member" }).click();
};

test.describe("the users of an installation", () => {
  test("an owner invites a person, who signs in and sees a project after getting a role in it", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    const link = await invite(page);

    expect(await page.content()).not.toContain(new URL(link).hash);

    await setPassword(visitor, link);

    await expect(
      visitor.getByRole("heading", { name: "No project yet" })
    ).toBeVisible();

    await expect(visitor.getByRole("link", { name: "Users" })).toBeHidden();

    await addToKiosk(page);

    await expect(page.getByLabel("Role of Nora Lind")).toHaveValue("editor");

    await visitor.goto("/");

    await expect(
      visitor.getByRole("heading", { name: "Flags", exact: true })
    ).toBeVisible();
  });

  test("an owner thinks again about removing a person", async ({
    page,
    shop: _shop,
  }) => {
    const menu = page.getByRole("button", { name: "Actions for Lena Hartwig" });

    await page.getByRole("link", { name: "Users" }).click();

    await expect(
      page.getByRole("heading", { name: "Users", exact: true })
    ).toBeVisible();

    await escapeQuestion(page, { item: "Remove", menu });

    await expect(menu).toBeFocused();
  });
});

test.describe("the menus of the navigation", () => {
  test("a menu opens and closes with the press that VoiceOver sends in Safari", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/projects/kiosk/flags");

    const account = page.getByRole("button", { name: "First Owner" });

    const press = async () => {
      await account.evaluate((button) => {
        for (const type of ["mousedown", "mouseup", "click"]) {
          const Kind = type === "click" ? PointerEvent : MouseEvent;

          button.dispatchEvent(
            new Kind(type, { bubbles: true, cancelable: true, detail: 0 })
          );
        }
      });
    };

    await press();

    await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused();

    await press();

    await expect(account).toHaveAttribute("aria-expanded", "false");
  });
});
