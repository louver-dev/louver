import { json } from "node:stream/consumers";

import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Str from "effect/String";

import { visit } from "#test/setup/late-code.ts";
import { inviteNora, noraEmail, startAsNora } from "#test/setup/nora.ts";
import {
  escapeQuestion,
  holdCall,
  shopTest as test,
} from "#test/setup/shop.ts";

const auditPageSize = 50;

const addToKiosk = async (page: Page, role: "Admin" | "Editor") => {
  const dialog = page.getByRole("dialog");

  await page.getByRole("link", { name: "Members of Kiosk" }).click();

  await expect(page).toHaveURL(/view=members/u);

  await page.getByRole("button", { name: "Add member" }).click();

  await dialog.getByRole("combobox", { name: "Person" }).click();

  await page.getByRole("combobox", { name: "Search people" }).fill(noraEmail);

  await page.getByRole("option", { name: "Nora Lind" }).click();

  await dialog.getByRole("radio", { name: role }).check();

  await dialog.getByRole("button", { name: "Add member" }).click();
};

const startAsAdmin = async (page: Page, visitor: Page, view: string) => {
  const role = page.getByLabel("Role of Nora Lind");

  await startAsNora(visitor, await inviteNora(page));

  await visitor.getByRole("heading", { name: "No project yet" }).waitFor();

  await addToKiosk(page, "Admin");

  await expect(role).toHaveValue("admin");

  await visitor.clock.install();

  await visit(visitor, `/projects/kiosk/settings?view=${view}`);

  return async () => {
    const saved = page.waitForResponse((response) =>
      Str.includes("members.set")(response.request().postData() ?? "")
    );

    await role.selectOption("viewer");

    await saved;

    await visitor.context().setOffline(true);

    await visitor.clock.fastForward("02:00");

    await visitor.context().setOffline(false);
  };
};

test.describe("the users of an installation", () => {
  test("an owner invites a person, who signs in and sees a project after getting a role in it", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    const link = await inviteNora(page);

    expect(await page.content()).not.toContain(new URL(link).hash);

    await startAsNora(visitor, link);

    await expect(
      visitor.getByRole("heading", { name: "No project yet" })
    ).toBeVisible();

    await expect(visitor.getByRole("link", { name: "Users" })).toBeHidden();

    await addToKiosk(page, "Editor");

    await expect(page.getByLabel("Role of Nora Lind")).toHaveValue("editor");

    await visitor.goto("/");

    await expect(
      visitor.getByRole("heading", { name: "Flags", exact: true })
    ).toBeVisible();
  });

  test("an owner thinks again about removing a person", async ({
    page,
    shop: _shop,
  }) => {
    const menu = page.getByRole("button", { name: "Actions for Lena Hartwig" });

    await page.getByRole("link", { name: "Users" }).click();

    await expect(
      page.getByRole("heading", { name: "Users", exact: true })
    ).toBeVisible();

    await escapeQuestion(page, { item: "Remove", menu });

    await expect(menu).toBeFocused();
  });
});

test.describe("an admin who loses the role while the settings are open", () => {
  test("can type on in the search", async ({ page, shop: _shop, visitor }) => {
    const loseRole = await startAsAdmin(page, visitor, "members");

    const search = visitor.getByRole("searchbox", { name: "Search members" });

    await search.pressSequentially("no");

    await loseRole();

    await expect(
      visitor.getByRole("button", { name: "Add member" })
    ).toBeHidden();

    await visitor.keyboard.type("ra");

    await expect(search).toHaveValue("nora");
  });

  test("is at the title if their switch goes away", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    const loseRole = await startAsAdmin(page, visitor, "environments");

    const change = visitor.getByRole("switch", { name: /in Production$/u });

    await change.focus();

    await loseRole();

    await expect(change).toBeHidden();

    await expect(
      visitor.getByRole("heading", { name: /^Environments/u })
    ).toBeFocused();
  });

  test("is at the title if their question goes away", async ({
    page,
    shop: _shop,
    visitor,
  }) => {
    const loseRole = await startAsAdmin(page, visitor, "project");

    const question = visitor.getByRole("dialog");

    await visitor.getByRole("button", { name: "Delete project" }).click();

    await question.getByRole("textbox").fill("kiosk");

    await loseRole();

    await expect(question).toBeHidden();

    await expect(
      visitor.getByRole("heading", { name: "Name", exact: true })
    ).toBeFocused();
  });
});

const removeNora = async (page: Page) => {
  const question = page.getByRole("alertdialog");

  await inviteNora(page);

  await page.getByRole("button", { name: "Actions for Nora Lind" }).click();

  await page.getByRole("menuitem", { name: "Remove" }).click();

  await expect(
    question.getByRole("checkbox", { name: /^Also take the name out/u })
  ).not.toBeChecked();

  await question.getByRole("button", { name: "Remove" }).click();

  await expect(page.getByText("Nora Lind is removed.")).toBeVisible();
};

const addSdkKeys = async (page: Page, count: number) => {
  const creation = page.waitForRequest((request) =>
    Str.includes("sdkKeys.create")(request.postData() ?? "")
  );

  await page.goto("/projects/kiosk/settings?view=sdk-keys");

  await page.getByRole("button", { name: "New SDK key" }).click();

  await page.getByLabel("Name").fill("Checkout");

  await page.getByLabel("Name").press("Enter");

  await expect(page.getByRole("button", { name: "Copy" })).toBeVisible();

  const request = await creation;

  await Promise.all(Arr.makeBy(count - 1, () => page.request.fetch(request)));
};

const removalIn = (page: Page) =>
  page.getByRole("listitem").filter({ hasText: /removed a person from/u });

const takeOutName = async (page: Page) => {
  await page
    .getByRole("button", { name: "Take out the name Nora Lind" })
    .press("Enter");

  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Take out the name" })
    .click();
};

const takeOutNameLate = async (page: Page) => {
  const { call } = await holdCall(page, "users.removeName");

  await takeOutName(page);

  const held = await call;

  await page.keyboard.press("Escape");

  await expect(
    page.getByRole("button", { name: "Take out the name Nora Lind" })
  ).toBeFocused();

  await held.continue();
};

const openFullPage = async (page: Page) => {
  await removeNora(page);

  await addSdkKeys(page, auditPageSize - 1);

  await page.goto("/audit-log");
};

test.describe("the name of a removed person", () => {
  test("an owner takes it out of the audit log", async ({
    page,
    shop: _shop,
  }) => {
    const nora = page.getByText("Nora Lind");

    await removeNora(page);

    await page.goto("/audit-log");

    await takeOutName(page);

    await expect(
      page.getByText("First Owner created an account for a removed person.")
    ).toBeVisible();

    await expect(nora).toHaveCount(0);

    await expect(removalIn(page)).toBeFocused();
  });

  test("the focus stays at the change if the person closes the question early", async ({
    page,
    shop: _shop,
  }) => {
    await removeNora(page);

    await page.goto("/audit-log");

    await takeOutNameLate(page);

    await expect(removalIn(page)).toBeFocused();
  });

  test("the focus goes to the next button when the change leaves the page", async ({
    page,
    shop: _shop,
  }) => {
    await openFullPage(page);

    await takeOutName(page);

    await expect(
      page.getByRole("button", { name: "Show 1 new change" })
    ).toBeVisible();

    await expect(
      page.getByRole("button", { name: "Show older" })
    ).toBeFocused();
  });
});

test.describe("the data of a person", () => {
  test("an owner downloads it, and the audit log says so", async ({
    page,
    shop: _shop,
  }) => {
    await inviteNora(page);

    await page.getByRole("button", { name: "Actions for Nora Lind" }).click();

    await page.getByRole("menuitem", { name: "Download data" }).click();

    const arrival = page.waitForEvent("download");

    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Download data" })
      .click();

    const download = await arrival;

    expect(download.suggestedFilename()).toMatch(/^louver-data-[\d-]+\.json$/u);

    const content = await json(await download.createReadStream());

    expect(content).toMatchObject({
      account: { email: noraEmail, name: "Nora Lind" },
      auditLog: [
        { about: "thisUser", by: "anotherUser", event: "user.created" },
        { about: "thisUser", by: "anotherUser", event: "user.dataRequested" },
      ],
    });

    await page.goto("/audit-log");

    await expect(
      page.getByText(
        "First Owner asked for the data that Louver stores about Nora Lind."
      )
    ).toBeVisible();
  });
});

test.describe("the menus of the navigation", () => {
  test("a menu opens and closes with the press that VoiceOver sends in Safari", async ({
    page,
    shop: _shop,
  }) => {
    await page.goto("/projects/kiosk/flags");

    const account = page.getByRole("button", { name: "First Owner" });

    const press = async () => {
      await account.evaluate((button) => {
        for (const type of ["mousedown", "mouseup", "click"]) {
          const Kind = type === "click" ? PointerEvent : MouseEvent;

          button.dispatchEvent(
            new Kind(type, { bubbles: true, cancelable: true, detail: 0 })
          );
        }
      });
    };

    await press();

    await expect(page.getByRole("menuitem", { name: "Profile" })).toBeFocused();

    await press();

    await expect(account).toHaveAttribute("aria-expanded", "false");
  });
});
