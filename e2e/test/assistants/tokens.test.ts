import { expect } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";

import { readHistory } from "../setup/history.ts";
import { shopTest as test } from "../setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

test("a user creates a token, and deletes it", async ({
  assistant,
  page,
  shop: _shop,
}) => {
  await page.goto("/assistants");

  const token = await test.step("create a token", async () => {
    await page.getByRole("button", { name: "Create token" }).click();

    await page.getByLabel("Name").fill("Release script");

    await page.getByLabel("Name").press("Enter");

    const secret = await page.getByLabel("Token", { exact: true }).inputValue();

    expect(await assistant.call(secret)).toBe(ok);

    return secret;
  });

  await test.step("leave nothing of the token in the page", async () => {
    expect(await readHistory(page)).not.toContain(token);

    await page.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByRole("button", { name: "Delete: Release script" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Users", exact: true }).click();

    await expect(page).toHaveURL("/users");

    await page.goBack();

    await expect(page).toHaveURL("/assistants");

    expect(await readHistory(page)).not.toContain(token);

    expect(await page.content()).not.toContain(token);
  });

  await test.step("delete the token", async () => {
    await page.getByRole("button", { name: "Delete: Release script" }).click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByText("No tokens.")).toBeVisible();

    expect(await assistant.call(token)).toBe(unauthorized);
  });
});
