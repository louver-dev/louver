import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Redacted from "effect/Redacted";

import { test } from "../setup/app.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const newFlag = { key: "from-assistant", project: "kiosk" };

test("a user connects an assistant, lets it change flags, and disconnects it", async ({
  assistant,
  installation,
  page,
}) => {
  await installation.addShop();

  const connected =
    await test.step("connect an assistant through the sign-in", async () => {
      await page.goto(assistant.signIn);

      await expect(page).toHaveURL(/\/sign-in\?/u);

      await page.getByLabel("Email").fill(owner.email);

      await page
        .getByLabel("Password", { exact: true })
        .fill(Redacted.value(password));

      await page.getByRole("button", { name: "Sign in" }).click();

      await page.waitForURL(/\/consent\?/u);

      await expect(page.getByText("assistant.test")).toBeVisible();

      await page.getByRole("button", { name: "Allow" }).click();

      await page.waitForURL(assistant.callback);

      const token = await assistant.receiveToken(page.url());

      expect(await assistant.call(token)).toBe(ok);

      expect(await assistant.createFlag(token, newFlag)).toBe(false);

      return token;
    });

  await test.step("copy the command for another assistant", async () => {
    await page.goto("/assistants");

    await page.getByRole("button", { name: "Copy: Codex" }).click();

    await expect(
      page.getByRole("status").filter({ hasText: "Copied" })
    ).toHaveCount(1);
  });

  await test.step("let the assistant change flags", async () => {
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

    expect(await assistant.createFlag(connected, newFlag)).toBe(true);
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
});
