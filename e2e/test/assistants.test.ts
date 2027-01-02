import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Str from "effect/String";

import type { Assistant } from "#test/setup/app.ts";
import { readHistory, readTraces } from "#test/setup/history.ts";
import { visit } from "#test/setup/late-code.ts";
import { enterPassword, shopTest as test } from "#test/setup/shop.ts";

const ok = HttpStatus.fromLiteral("Ok");
const unauthorized = HttpStatus.fromLiteral("Unauthorized");

const newFlag = { key: "from-assistant", project: "kiosk" };

const allow = async (page: Page, assistant: Assistant) => {
  await expect(page.getByText("assistant.test")).toBeVisible();

  await page.getByRole("button", { name: "Allow" }).click();

  await page.waitForURL(assistant.callback);

  return await assistant.receiveToken(page.url());
};

const connect = async (page: Page, assistant: Assistant) => {
  await page.context().clearCookies();

  await page.goto(assistant.signIn);

  await expect(page).toHaveURL(/\/sign-in\?/u);

  await enterPassword(page);

  await page.waitForURL(/\/consent\?/u);

  return await allow(page, assistant);
};

const allowChanges = async (page: Page) => {
  const access = (rights: string) =>
    page.getByRole("button", {
      name: `Change what The assistant can do: ${rights}`,
    });

  const dialog = page.getByRole("dialog");
  const errors = dialog.getByRole("alert");

  await access("Read only").click();

  await expect(errors).toHaveText(["", ""]);

  await dialog.getByLabel("Read and change").check();

  await dialog.getByLabel("All projects").uncheck();

  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(errors).toHaveText(["Choose at least one project.", ""]);

  await dialog.getByLabel("Kiosk").check();

  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(access("Read and change, Kiosk")).toBeFocused();
};

const createToken = async (page: Page) => {
  await page.goto("/assistants");

  await page.getByRole("button", { name: "Create token" }).click();

  await page.getByLabel("Name").fill("Release script");

  await page.getByLabel("Name").press("Enter");

  const token = await page.getByLabel("Token", { exact: true }).inputValue();

  expect(await readHistory(page)).not.toContain(token);

  await page.getByRole("button", { name: "Done" }).click();

  return token;
};

test.describe("the assistants of a user", () => {
  test("a connected assistant reads, then changes one project, until the user disconnects it", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    const token = await connect(page, assistant);

    expect(await assistant.call(token)).toBe(ok);

    expect(await assistant.createFlag(token, newFlag)).toBe(false);

    await page.goto("/assistants");

    await allowChanges(page);

    expect(await assistant.createFlag(token, newFlag)).toBe(true);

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

  test("a user whose session ended before the consent signs in and allows access", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    await page.goto(assistant.signIn);

    await page.waitForURL(/\/consent\?/u);

    await page.context().clearCookies();

    await page.reload();

    await expect(page).toHaveURL(/\/sign-in\?next=/u);

    const pageLoads: string[] = [];

    page.on("domcontentloaded", (loaded) => {
      pageLoads.push(loaded.url());
    });

    await enterPassword(page);

    await expect(
      page.getByRole("heading", { name: "Allow access?" })
    ).toBeFocused();

    expect(pageLoads).toStrictEqual([]);

    expect(await assistant.call(await allow(page, assistant))).toBe(ok);
  });

  test("a user opens the consent again if it did not open after the sign-in", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    await page.context().clearCookies();

    await page.goto(assistant.signIn);

    await page.clock.install();

    await page.route(
      "**/consent?*",
      async (route) => {
        await route.fulfill({ status: HttpStatus.fromLiteral("NoContent") });
      },
      { times: 1 }
    );

    const isLoading = page.waitForRequest("**/consent?*");

    await enterPassword(page);

    await isLoading;

    await page.clock.fastForward("00:11");

    await page.getByRole("link", { name: "Try again" }).click();

    await expect(
      page.getByRole("heading", { name: "Allow access?" })
    ).toBeVisible();
  });

  test("a token leaves no trace in the page, and gives access until the user deletes it", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    const token = await createToken(page);

    const remove = page.getByRole("button", { name: "Delete: Release script" });

    await remove.waitFor();

    await page.getByRole("link", { name: "Users", exact: true }).click();

    await page.waitForURL("/users");

    await page.goBack();

    await expect(remove).toBeVisible();

    expect(await readTraces(page)).not.toContain(token);

    expect(await assistant.call(token)).toBe(ok);

    await remove.click();

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByText("No tokens.")).toBeVisible();

    expect(await assistant.call(token)).toBe(unauthorized);
  });

  test("a user finds a token by pasting all of it, and it gets into no address", async ({
    page,
    shop: _shop,
  }) => {
    const search = page.getByRole("searchbox", { name: "Search tokens" });
    const row = page.getByRole("row", { name: "Release script" });

    const token = await createToken(page);

    const end = Str.takeRight(4)(token);

    await visit(page, "/assistants?tokens=nightly");

    await page.getByText("No token found").waitFor();

    await search.fill(token);

    await expect(row).toBeVisible();

    await expect(page).toHaveURL(`/assistants?tokens=${end}`);

    await visit(page, `/assistants?tokens=${token}`);

    await expect(page).toHaveURL("/assistants");

    await page.goBack();

    await expect(search).toHaveValue(end);

    expect(await readTraces(page)).not.toContain(token);
  });
});
