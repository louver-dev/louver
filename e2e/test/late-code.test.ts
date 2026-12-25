import { expect } from "@playwright/test";
import type { Request, Route } from "@playwright/test";

import { shopTest as test } from "./setup/shop.ts";

const flagsCode = "**/assets/flags-*.js";

const isScript = (request: Request) => request.resourceType() === "script";
const isPageLoad = (request: Request) => request.resourceType() === "document";

const removeFile = async (route: Route) => {
  await route.continue({
    url: new URL("/assets/removed.js", route.request().url()).href,
  });
};

for (const { address, title } of [
  { address: "/projects/kiosk/flags", title: "Flags" },
  { address: "/projects/kiosk/flags/new-checkout", title: "New checkout" },
  { address: "/assistants", title: "Assistants (MCP)" },
  { address: "/profile", title: "Profile" },
]) {
  test(`${address} shows its content before its code, and keeps it`, async ({
    page,
    shop: _shop,
  }) => {
    const code = Promise.withResolvers<undefined>();
    const requested: string[] = [];

    page.on("request", (request) => {
      if (isScript(request)) {
        requested.push(new URL(request.url()).pathname);
      }
    });

    await page.route("**/assets/*.js", async (route) => {
      await code.promise;

      await route.continue();
    });

    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('[aria-busy="true"], .state-page')) {
          document.documentElement.classList.add("flashed");
        }
      }).observe(document, { childList: true, subtree: true });

      addEventListener("louver:ready", () => {
        document.documentElement.classList.add("started");
      });
    });

    const response = await page.goto(address, { waitUntil: "commit" });

    await page.waitForFunction(
      (text) =>
        performance.getEntriesByName("first-contentful-paint").length > 0 &&
        document.querySelector("h1")?.textContent === text,
      title
    );

    code.resolve(undefined);

    await page.waitForLoadState();

    await expect(page.locator(".started")).toBeVisible();

    await page.getByRole("button", { name: "Dark view" }).click();

    await expect(page.locator('html[data-theme="dark"]')).toBeVisible();

    await expect(page.locator(".flashed")).toBeHidden();

    const html = (await response?.text()) ?? "";

    expect(requested.length).toBeGreaterThan(1);

    expect(requested.filter((path) => !html.includes(path))).toStrictEqual([]);
  });
}

test.describe("after an update of Louver", () => {
  test.use({ logsErrors: true });

  test("a person gets the new version when the code of a page is gone", async ({
    page,
    shop: { openFlags },
  }) => {
    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await page.route(flagsCode, removeFile);

    await openFlags();

    await isLoadedAgain;

    await page.unroute(flagsCode);

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a page whose code stays away loads again only once", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    const pageLoads: string[] = [];

    page.on("request", (request) => {
      if (isPageLoad(request)) {
        pageLoads.push(request.url());
      }
    });

    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await page.route(flagsCode, removeFile);

    await openFlags();

    await isLoadedAgain;

    await page.waitForLoadState();

    await expect(problem).toBeVisible();

    const isMissingAgain = page.waitForEvent("console");

    await retry.click();

    await isMissingAgain;

    await expect(problem).toBeVisible();

    await expect(
      page.getByRole("link", { exact: true, name: "Segments" })
    ).toBeVisible();

    expect(pageLoads).toHaveLength(1);
  });
});

test("a link loads the code of its page when a person points at it", async ({
  page,
  shop: _shop,
}) => {
  const isLoading = page.waitForRequest(flagsCode);

  await page.getByRole("link", { exact: true, name: "Flags" }).hover();

  const code = await isLoading;

  expect(code.method()).toBe("GET");
});
