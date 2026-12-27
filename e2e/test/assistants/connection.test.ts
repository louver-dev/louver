import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";

import type { Assistant } from "../setup/app.ts";
import { enterPassword, shopTest as test } from "../setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const newFlag = { key: "from-assistant", project: "kiosk" };

const allow = async (page: Page, assistant: Assistant) => {
  await page.getByRole("button", { name: "Allow" }).click();

  await page.waitForURL(assistant.callback);

  return await assistant.receiveToken(page.url());
};

const connect = async (page: Page, assistant: Assistant) => {
  await page.goto(assistant.signIn);

  const token = await allow(page, assistant);

  await page.goto("/assistants");

  return token;
};

test.describe("the connection of an assistant", () => {
  test("a user connects an assistant through the sign-in, and it can only read", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    await page.context().clearCookies();

    await page.goto(assistant.signIn);

    await expect(page).toHaveURL(/\/sign-in\?/u);

    await enterPassword(page);

    await page.waitForURL(/\/consent\?/u);

    await expect(page.getByText("assistant.test")).toBeVisible();

    const token = await allow(page, assistant);

    expect(await assistant.call(token)).toBe(ok);

    expect(await assistant.createFlag(token, newFlag)).toBe(false);
  });

  test("a user copies the command for an assistant", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/assistants");

    await page.getByRole("button", { name: "Copy: Codex" }).click();

    await expect(
      page.getByRole("status").filter({ hasText: "Copied" })
    ).toHaveCount(1);
  });

  test("a user lets an assistant change the flags of a project", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    const token = await connect(page, assistant);

    await page
      .getByRole("button", {
        name: "Change what The assistant can do: Read only",
      })
      .click();

    const dialog = page.getByRole("dialog");

    await dialog.getByLabel("Read and change").check();

    await dialog.getByLabel("All projects").uncheck();

    await dialog.getByRole("button", { name: "Save" }).click();

    await expect(dialog.getByRole("alert")).toHaveText(
      "Choose at least one project."
    );

    await dialog.getByLabel("Kiosk").check();

    await dialog.getByRole("button", { name: "Save" }).click();

    await expect(
      page.getByRole("button", {
        name: "Change what The assistant can do: Read and change, Kiosk",
      })
    ).toBeFocused();

    expect(await assistant.createFlag(token, newFlag)).toBe(true);
  });

  test("an assistant that a user disconnects has no access any more", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    const token = await connect(page, assistant);

    await page
      .getByRole("button", { name: "Disconnect: The assistant" })
      .click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Disconnect" })
      .click();

    await expect(
      page.getByText("No assistant is connected yet.")
    ).toBeVisible();

    expect(await assistant.call(token)).toBe(unauthorized);
  });
});
