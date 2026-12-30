import type { Page } from "@playwright/test";

/** Opens the form that renames an environment, on the settings of a project, and enters the new name. */
export const enterNewName = async (
  page: Page,
  { from, to }: { readonly from: string; readonly to: string }
) => {
  await page.getByRole("button", { name: `Actions for ${from}` }).click();

  await page.getByRole("menuitem", { name: "Rename" }).click();

  await page.getByRole("textbox", { name: "Name" }).fill(to);
};
