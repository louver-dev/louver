import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";

import { readHistory, readTraces } from "../setup/history.ts";
import { shopTest as test } from "../setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const createToken = async (page: Page) => {
  await page.goto("/assistants");

  await page.getByRole("button", { name: "Create token" }).click();

  await page.getByLabel("Name").fill("Release script");

  await page.getByLabel("Name").press("Enter");

  return await page.getByLabel("Token", { exact: true }).inputValue();
};

test.describe("the tokens of a user", () => {
  test("a token gives access until the user deletes it", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    const token = await createToken(page);

    expect(await assistant.call(token)).toBe(ok);

    await page.getByRole("button", { name: "Done" }).click();

    await page.getByRole("button", { name: "Delete: Release script" }).click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByText("No tokens.")).toBeVisible();

    expect(await assistant.call(token)).toBe(unauthorized);
  });

  test("nothing of a new token stays in the page", async ({
    page,
    shop: _shop,
  }) => {
    const token = await createToken(page);

    expect(await readHistory(page)).not.toContain(token);

    await page.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByRole("button", { name: "Delete: Release script" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Users", exact: true }).click();

    await expect(page).toHaveURL("/users");

    await page.goBack();

    await expect(page).toHaveURL("/assistants");

    expect(await readTraces(page)).not.toContain(token);
  });
});
