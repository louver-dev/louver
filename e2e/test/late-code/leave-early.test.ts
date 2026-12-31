import { expect } from "@playwright/test";

import { failAfterLeaving, markStart } from "#test/setup/late-code.ts";
import { shopTest as test } from "#test/setup/shop.ts";

test.describe("a person who leaves a page before its code is there", () => {
  test("the links of the next page work", async ({ colleague }) => {
    await failAfterLeaving(colleague, "**/assets/settings-*.js");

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
});
