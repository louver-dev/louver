import { expect } from "@playwright/test";

import { noraEmail } from "#test/setup/nora.ts";
import { holdCall, shopTest as test } from "#test/setup/shop.ts";

test.describe("a form that waits for the server", () => {
  test("a new owner stays an owner, whatever the person presses meanwhile", async ({
    page,
    shop: _shop,
  }) => {
    const dialog = page.getByRole("dialog");
    const name = dialog.getByLabel("Name");
    const owner = dialog.getByLabel("Owner");

    await page.goto("/users");

    const { call } = await holdCall(page, "users.create");

    await page.getByRole("button", { name: "Invite user" }).click();

    await name.fill("Nora Lind");

    await dialog.getByLabel("Email").fill(noraEmail);

    await owner.check();

    await name.press("Enter");

    const request = await call;

    await expect(owner).toBeDisabled();

    await expect(name).toBeFocused();

    await page.keyboard.type(" too late");

    await expect(name).toHaveValue("Nora Lind");

    await owner.press("Space");

    await expect(owner).toBeChecked();

    await request.continue();

    await dialog.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByText("Nora Lind is invited and sees all projects.")
    ).toBeVisible();
  });

  test("a new token keeps its limits in a form that the person opens again", async ({
    page,
    shop: _shop,
  }) => {
    const dialog = page.getByRole("dialog");
    const expires = dialog.getByLabel("Expires");
    const open = page.getByRole("button", { name: "Create token" });
    const readOnly = dialog.getByRole("radio", { name: "Read only" });

    await page.goto("/assistants");

    const { call } = await holdCall(page, "accessTokens.create");

    await open.click();

    await dialog.getByLabel("Name").fill("Release script");

    await dialog.getByLabel("Name").press("Enter");

    const request = await call;

    await page.keyboard.press("Escape");

    await dialog.waitFor({ state: "hidden" });

    await open.click();

    await expect(expires).toBeDisabled();

    await expires.press("ArrowDown");

    await readOnly.press("ArrowDown");

    await dialog.getByLabel("All projects").press("Space");

    await expect(expires).toHaveValue("quarter");

    await expect(readOnly).toBeChecked();

    await expect(dialog.getByLabel("All projects")).toBeChecked();

    await request.continue();

    await dialog.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByRole("button", {
        name: "Change what Release script can do: Read only",
      })
    ).toBeVisible();
  });
});
