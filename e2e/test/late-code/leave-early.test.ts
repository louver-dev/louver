import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import * as Effect from "effect/Effect";
import * as HttpStatus from "effect/http/HttpStatus";

import {
  failAfterLeaving,
  holdCode,
  markStart,
  watchForProblem,
} from "#test/setup/late-code.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const noContent = HttpStatus.fromLiteral("NoContent");

const problemOf = (page: Pick<Page, "getByRole">) =>
  page.getByRole("heading", { name: "This page cannot load" });

const readProblem = () => sessionStorage.getItem("problem");

const delayNextPage = async (page: Pick<Page, "route">) => {
  await page.route("**/kiosk/segments", async (route) => {
    await Effect.runPromise(Effect.sleep("500 millis"));

    await route.continue();
  });
};

const settingsCode = "**/assets/settings-*.js";

const openFlagsWithoutSettings = async (
  page: Pick<
    Page,
    "addInitScript" | "getByRole" | "goto" | "route" | "waitForRequest"
  >
) => {
  const isLoading = page.waitForRequest(settingsCode);

  await markStart(page);

  const failCode = await holdCode(page, settingsCode, async (route) => {
    await route.abort();
  });

  await page.goto("/projects/kiosk/flags");

  await expect(page.getByRole("document")).toContainClass("started");

  await isLoading;

  return failCode;
};

const openSettings = async (page: Pick<Page, "getByRole" | "waitForURL">) => {
  await page.getByRole("link", { exact: true, name: "Settings" }).click();

  await page.waitForURL("**/kiosk/settings");
};

const openSettingsWithoutCode = async (
  page: Parameters<typeof openFlagsWithoutSettings>[0] &
    Parameters<typeof openSettings>[0]
) => {
  const failCode = await openFlagsWithoutSettings(page);

  await openSettings(page);

  return failCode;
};

const comeBack = async (page: Pick<Page, "evaluate">) => {
  await page.evaluate(() => {
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  });
};

const settingsOf = (page: Pick<Page, "getByRole">) =>
  page.getByRole("navigation", { name: "Parts of the settings" });

const askForNoPage = async (page: Pick<Page, "evaluate" | "route">) => {
  const left = Promise.withResolvers<undefined>();

  await page.route("**/no-page", async (route) => {
    await route.fulfill({ status: noContent });

    left.resolve(undefined);
  });

  await page.evaluate(() => {
    location.assign("/no-page");
  });

  await left.promise;
};

test.describe("a person who leaves a page before its code is there", () => {
  test("the links of the next page work", async ({ colleague }) => {
    await failAfterLeaving(colleague, settingsCode);

    await colleague.goto("/projects/kiosk/settings", {
      waitUntil: "domcontentloaded",
    });

    await colleague.goto("/projects/kiosk/flags");

    await colleague
      .getByRole("link", { exact: true, name: "Segments" })
      .click();

    await expect(
      colleague.getByRole("heading", { exact: true, name: "Segments" })
    ).toBeVisible();
  });

  test("the next page does not say that it cannot load", async ({
    colleague,
  }) => {
    await colleague.clock.install();

    await failAfterLeaving(colleague, "**/assets/workspace-*.js");

    await colleague.goto("/projects/kiosk/settings", {
      waitUntil: "domcontentloaded",
    });

    await colleague.clock.fastForward("00:02");

    await markStart(colleague);

    await colleague.goto("/nothing-here");

    await expect(colleague.getByRole("document")).toContainClass("started");

    await expect(
      colleague.getByRole("heading", { name: "This page does not exist" })
    ).toBeVisible();
  });

  test("a link opens the next page, and no message shows before it", async ({
    colleague,
  }) => {
    await watchForProblem(colleague);

    await holdCode(colleague);

    await delayNextPage(colleague);

    await colleague.goto("/projects/kiosk/settings", { waitUntil: "commit" });

    await colleague
      .getByRole("link", { exact: true, name: "Segments" })
      .click();

    await colleague.waitForURL("**/kiosk/segments", { waitUntil: "commit" });

    expect(await colleague.evaluate(readProblem)).toBeNull();
  });

  test("the next page also comes while a part of the page loads, and no message shows before it", async ({
    colleague,
  }) => {
    await watchForProblem(colleague);

    await openSettingsWithoutCode(colleague);

    await delayNextPage(colleague);

    await colleague.goto("/projects/kiosk/segments", { waitUntil: "commit" });

    expect(await colleague.evaluate(readProblem)).toBeNull();
  });

  test("no message shows in a browser without `beforeunload`, such as on an iPhone", async ({
    colleague,
  }) => {
    await colleague.addInitScript(() => {
      addEventListener("beforeunload", (event) => {
        event.stopImmediatePropagation();
      });
    });

    await watchForProblem(colleague);

    await openSettingsWithoutCode(colleague);

    await delayNextPage(colleague);

    await colleague.evaluate(() => {
      location.assign("/projects/kiosk/segments");
    });

    await colleague.waitForURL("**/kiosk/segments", { waitUntil: "commit" });

    expect(await colleague.evaluate(readProblem)).toBeNull();
  });

  test.describe("with the logs of Firefox about files that it stops loading", () => {
    test.use({ logsErrors: true });

    test("a page that did not start before the person left works after Back", async ({
      colleague,
    }) => {
      await markStart(colleague);

      const loadCode = await holdCode(colleague);

      await colleague.goto("/projects/kiosk/flags", { waitUntil: "commit" });

      await expect(
        colleague.getByRole("link", { exact: true, name: "Segments" })
      ).toBeVisible();

      await askForNoPage(colleague);

      await comeBack(colleague);

      loadCode();

      await expect(colleague.getByRole("document")).toContainClass("started");
    });
  });

  test("a page that started does not load again after Back", async ({
    colleague,
  }) => {
    await markStart(colleague);

    await colleague.goto("/profile");

    await expect(colleague.getByRole("document")).toContainClass("started");

    const name = colleague.getByRole("textbox", { name: "Name" });

    await name.fill("Somebody else");

    await comeBack(colleague);

    await colleague
      .getByRole("button", { exact: true, name: "Deutsch" })
      .click();

    await expect(
      colleague.getByRole("heading", { name: "Profil" })
    ).toBeVisible();

    await expect(name).toHaveValue("Somebody else");
  });

  test("a part that was still loading comes at once after Back", async ({
    colleague,
  }) => {
    const failCode = await openSettingsWithoutCode(colleague);

    await askForNoPage(colleague);

    await comeBack(colleague);

    await colleague.unroute(settingsCode);

    failCode();

    await expect(settingsOf(colleague)).toBeVisible();
  });

  test("a click on a link inside Louver shows that the person stays", async ({
    colleague,
  }) => {
    const failCode = await openFlagsWithoutSettings(colleague);

    await askForNoPage(colleague);

    failCode();

    await colleague.unroute(settingsCode);

    await openSettings(colleague);

    await expect(settingsOf(colleague)).toBeVisible();
  });

  test("a page that stays after all says that it cannot load", async ({
    colleague,
  }) => {
    await colleague.clock.install();

    await colleague.goto("/projects/kiosk/flags");

    await askForNoPage(colleague);

    await colleague.evaluate(() => {
      dispatchEvent(new Event("louver:broken"));
    });

    const problem = problemOf(colleague);

    await expect(problem).toBeHidden();

    await colleague.clock.fastForward("00:30");

    await expect(problem).toBeVisible();
  });
});
