import { expect } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

const email = "nora@kiosk.example";
const passphrase = "correct horse battery";

test("an owner invites a person, who sets a password and sees a project after getting a role", async ({
  browser,
  page,
  shop: _shop,
}) => {
  const link = await test.step("invite the person", async () => {
    await page.getByRole("link", { name: "Users" }).click();

    await page.getByRole("button", { name: "Invite user" }).click();

    const dialog = page.getByRole("dialog");

    await expect(dialog.getByLabel("Name")).toBeFocused();

    await dialog.getByLabel("Name").fill("Nora Lind");

    await dialog.getByLabel("Email").fill(email);

    await dialog.getByRole("button", { name: "Create link" }).click();

    await expect(dialog.getByRole("button", { name: "Copy" })).toBeFocused();

    const address = await dialog.getByLabel("Link").inputValue();

    await dialog.getByRole("button", { name: "Done" }).click();

    expect(await page.content()).not.toContain(new URL(address).hash);

    return address;
  });

  const context = await browser.newContext();

  const visitor = await context.newPage();

  await test.step("set the password and sign in", async () => {
    await visitor.goto(link);

    await visitor.getByLabel("New password").fill(passphrase);

    await visitor.getByRole("button", { name: "Save password" }).click();

    await visitor.getByLabel("Email").fill(email);

    await visitor.getByLabel("Password", { exact: true }).fill(passphrase);

    await visitor.getByRole("button", { name: "Sign in" }).click();

    await expect(
      visitor.getByRole("heading", { name: "No project yet" })
    ).toBeVisible();

    await expect(visitor.getByRole("link", { name: "Users" })).toBeHidden();
  });

  await test.step("give the person a role", async () => {
    await page.getByRole("link", { name: "Members of Kiosk" }).click();

    await page.getByRole("button", { name: "Add member" }).click();

    const dialog = page.getByRole("dialog");

    await dialog
      .getByLabel("Person")
      .selectOption({ label: `Nora Lind (${email})` });

    await dialog.getByRole("radio", { name: "Editor" }).check();

    await dialog.getByRole("button", { name: "Add member" }).click();

    await expect(page.getByLabel("Role of Nora Lind")).toHaveValue("editor");
  });

  await test.step("see the project", async () => {
    await visitor.goto("/");

    await expect(
      visitor.getByRole("heading", { name: "Flags", exact: true })
    ).toBeVisible();
  });

  await context.close();

  await test.step("think again about removing the person", async () => {
    const menu = page.getByRole("button", { name: "Actions for Nora Lind" });

    await page.getByRole("link", { name: "Users" }).click();

    await menu.click();

    await page.getByRole("menuitem", { name: "Remove" }).click();

    await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();

    await page.keyboard.press("Escape");

    await expect(menu).toBeFocused();
  });
});

test("an owner creates a second project and goes back with the menu", async ({
  page,
  shop: _shop,
}) => {
  await page.getByRole("button", { name: "Project Kiosk" }).click();

  await page.getByRole("menuitem", { name: "New project" }).click();

  await page.getByLabel("Name").fill("Bakery");

  await expect(page.getByLabel("Key")).toHaveValue("bakery");

  await page.getByRole("checkbox", { name: "Staging" }).uncheck();

  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page).toHaveURL("/projects/bakery/flags");

  await page.getByRole("link", { name: "Segments" }).click();

  await page.getByRole("button", { name: "Project Bakery" }).click();

  await page.getByRole("menuitem", { name: "Kiosk" }).click();

  await expect(page).toHaveURL("/projects/kiosk/segments");

  await expect(
    page.getByRole("heading", { level: 1, name: "Segments" })
  ).toBeFocused();
});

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
