import { expect } from "@playwright/test";

import { holdCall, shopTest as test } from "#test/setup/shop.ts";

test.describe("an installation with 13 projects", () => {
  test.use({ moreProjects: 12 });

  test("a user finds a project with the search of the menu", async ({
    page,
    shop: _shop,
  }) => {
    await page.getByRole("combobox", { name: "Project" }).click();

    await page
      .getByRole("combobox", { name: "Search projects" })
      .fill("branch-12");

    const option = page.getByRole("option", { name: /^Branch/u });

    await expect(option).toHaveCount(1);

    await option.click();

    await expect(page).toHaveURL(/\/projects\/branch-12\/settings$/u);
  });

  test("a user creates a token that can change only the project from a search", async ({
    assistant,
    page,
    shop: _shop,
  }) => {
    await page.goto("/assistants");

    await page.getByRole("button", { name: "Create token" }).click();

    const dialog = page.getByRole("dialog");

    await dialog.getByLabel("Name").fill("Release script");

    await dialog.getByLabel("Read and change").check();

    await dialog.getByLabel("All projects").uncheck();

    await dialog
      .getByRole("searchbox", { name: "Search projects" })
      .fill("branch-12");

    const found = dialog.getByRole("checkbox", { name: /^Branch/u });

    await expect(found).toHaveCount(1);

    const { call } = await holdCall(page, '"first":["');

    await found.check();

    const create = dialog.getByRole("button", { name: "Create token" });

    await create.click();

    const isChecking = dialog.getByText("Louver is still checking");

    await expect(isChecking).toBeVisible();

    const check = await call;

    await check.continue();

    await expect(isChecking).toBeHidden();

    await create.click();

    const token = await page.getByLabel("Token", { exact: true }).inputValue();

    await page.getByRole("button", { name: "Done" }).click();

    await expect(
      page.getByRole("button", {
        name: "Change what Release script can do: Read and change, Branch 12",
      })
    ).toBeVisible();

    const flag = { key: "from-script" };

    expect([
      await assistant.createFlag(token, { ...flag, project: "branch-12" }),
      await assistant.createFlag(token, { ...flag, project: "branch-1" }),
    ]).toStrictEqual([true, false]);
  });
});
