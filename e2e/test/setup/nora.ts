import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

/** The address of Nora, whom the owner can invite. */
export const noraEmail = "nora@kiosk.example";

const passphrase = "correct horse battery";

/** Invites Nora, who has no role in any project yet, and returns the link for the first password. */
export const inviteNora = async (page: Page) => {
  const dialog = page.getByRole("dialog");

  await page.getByRole("link", { name: "Users" }).click();

  await expect(page).toHaveURL("/users");

  await page.getByRole("button", { name: "Invite user" }).click();

  await expect(dialog.getByLabel("Name")).toBeFocused();

  await dialog.getByLabel("Name").fill("Nora Lind");

  await dialog.getByLabel("Email").fill(noraEmail);

  await dialog.getByRole("button", { name: "Create link" }).click();

  await expect(dialog.getByRole("button", { name: "Copy" })).toBeFocused();

  const link = await dialog.getByLabel("Link").inputValue();

  await dialog.getByRole("button", { name: "Done" }).click();

  return link;
};

/** Sends the form for the sign-in of Nora. */
export const signInAsNora = async (
  page: Pick<Page, "getByLabel" | "getByRole">
) => {
  await page.getByLabel("Email").click();

  await page.getByLabel("Email").fill(noraEmail);

  await page.getByLabel("Password", { exact: true }).fill(passphrase);

  await page.getByRole("button", { name: "Sign in" }).click();
};

/** Opens the `link` of an invitation, sets the first password of Nora and signs in. */
export const startAsNora = async (visitor: Page, link: string) => {
  await visitor.goto(link);

  await visitor.getByLabel("New password").fill(passphrase);

  await visitor.getByRole("button", { name: "Save password" }).click();

  await signInAsNora(visitor);
};
