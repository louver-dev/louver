import { expect } from "@playwright/test";
import * as Str from "effect/String";

import { markStart } from "#test/setup/late-code.ts";
import { shopTest as test } from "#test/setup/shop.ts";

const untilServerIsFree = 20_000;

test.describe("a page before its code", () => {
  for (const { address, heading, title } of [
    {
      address: "/projects/kiosk/flags",
      heading: "Flags",
      title: "the list of flags shows before its code, and links to all of it",
    },
    {
      address: "/projects/kiosk/flags/new-checkout",
      heading: "New checkout",
      title: "a flag shows before its code, and links to all of it",
    },
    {
      address: "/assistants",
      heading: "Assistants (MCP)",
      title: "the assistants show before their code, and link to all of it",
    },
    {
      address: "/profile",
      heading: "Profile",
      title: "the profile shows before its code, and links to all of it",
    },
  ]) {
    test(title, async ({ page, shop: _shop }) => {
      const html = Promise.withResolvers<string>();
      let loaded = "";

      await page.route("**/assets/*.js", async (route) => {
        const { pathname } = new URL(route.request().url());

        const linked = await html.promise;

        if (Str.includes(pathname)(linked)) {
          await route.continue();
        }
      });

      await page.addInitScript(() => {
        new MutationObserver(() => {
          if (
            document.querySelector('[aria-busy="true"], .state-page') !== null
          ) {
            document.documentElement.classList.add("flashed");
          }
        }).observe(document, { childList: true, subtree: true });
      });

      await markStart(page);

      await expect(async () => {
        const response = await page.goto(address, { waitUntil: "commit" });

        const text = (await response?.text()) ?? "";

        expect(
          text,
          "a busy server sends the page before its data"
        ).not.toContain('aria-busy="true"');

        loaded = text;
      }).toPass({ timeout: untilServerIsFree });

      await page.waitForFunction(
        (text) =>
          performance.getEntriesByName("first-contentful-paint").length > 0 &&
          document.querySelector("h1")?.textContent === text,
        heading
      );

      html.resolve(loaded);

      await expect(page.getByRole("document")).toContainClass("started");

      await page.getByRole("button", { name: "Dark view" }).click();

      await expect(page.getByRole("document")).toHaveAttribute(
        "data-theme",
        "dark"
      );

      await expect(page.getByRole("document")).not.toContainClass("flashed");
    });
  }
});
