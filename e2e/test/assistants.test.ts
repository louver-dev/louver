import { expect } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";

import { test } from "./setup/app.ts";

const email = "lena@kiosk.example";
const passphrase = "correct horse battery";
const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const readHistory = () => JSON.stringify(history.state);

test("a user connects an assistant, creates a token, and takes both away", async ({
  assistant,
  context,
  installation,
  page,
}) => {
  await test.step("set up the user", async () => {
    await page.goto("/");

    await page
      .getByLabel("Code from the server log")
      .fill(installation.setupCode);

    await page.getByLabel("Name").fill("Lena Hofmann");

    await page.getByLabel("Email").fill(email);

    await page.getByLabel("New password").fill(passphrase);

    await page.getByRole("button", { name: "Create account" }).click();

    await expect(
      page.getByRole("heading", { name: "Create your first project" })
    ).toBeVisible();

    await context.clearCookies();
  });

  const connected =
    await test.step("connect an assistant through the sign-in", async () => {
      await page.goto(assistant.signIn);

      await expect(page).toHaveURL(/\/sign-in\?/u);

      await page.getByLabel("Email").fill(email);

      await page.getByLabel("Password", { exact: true }).fill(passphrase);

      await page.getByRole("button", { name: "Sign in" }).click();

      await page.waitForURL(/\/consent\?/u);

      await expect(page.getByText("assistant.test")).toBeVisible();

      await page.getByRole("button", { name: "Allow" }).click();

      await page.waitForURL(assistant.callback);

      const token = await assistant.receiveToken(page.url());

      expect(await assistant.call(token)).toBe(ok);

      return token;
    });

  await test.step("copy the command for another assistant", async () => {
    await page.goto("/assistants");

    await page.getByRole("button", { name: "Copy: Codex" }).click();

    await expect(
      page.getByRole("status").filter({ hasText: "Copied" })
    ).toHaveCount(1);
  });

  await test.step("disconnect the assistant", async () => {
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

    expect(await assistant.call(connected)).toBe(unauthorized);
  });

  const token = await test.step("create a token", async () => {
    await page.getByRole("button", { name: "Create token" }).click();

    await page.getByLabel("Name").fill("Release script");

    await page.getByLabel("Name").press("Enter");

    const secret = await page.getByLabel("Token", { exact: true }).inputValue();

    expect(await assistant.call(secret)).toBe(ok);

    return secret;
  });

  await test.step("leave nothing of the token in the page", async () => {
    expect(await page.evaluate(readHistory)).not.toContain(token);

    await page.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByRole("button", { name: "Delete: Release script" })
    ).toBeVisible();

    await page.getByRole("link", { name: "Users", exact: true }).click();

    await expect(page).toHaveURL("/users");

    await page.goBack();

    await expect(page).toHaveURL("/assistants");

    expect(await page.evaluate(readHistory)).not.toContain(token);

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
