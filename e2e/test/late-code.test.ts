import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Request, Route } from "@playwright/test";
import * as Redacted from "effect/Redacted";

import { shopTest as test } from "./setup/shop.ts";

const flagsCode = "**/assets/flags-*.js";

const isPageLoad = (request: Request) => request.resourceType() === "document";

const markStart = () => {
  addEventListener("louver:ready", () => {
    document.documentElement.classList.add("started");
  });
};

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
  test(`${address} shows its content before its code, and needs only the code that its HTML links to`, async ({
    page,
    shop: _shop,
  }) => {
    const html = Promise.withResolvers<string>();
    let loaded = "";

    await page.route("**/assets/*.js", async (route) => {
      const { pathname } = new URL(route.request().url());

      const linked = await html.promise;

      if (linked.includes(pathname)) {
        await route.continue();
      }
    });

    await page.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('[aria-busy="true"], .state-page')) {
          document.documentElement.classList.add("flashed");
        }
      }).observe(document, { childList: true, subtree: true });
    });

    await page.addInitScript(markStart);

    await expect(async () => {
      const response = await page.goto(address, { waitUntil: "commit" });

      const text = (await response?.text()) ?? "";

      expect(
        text,
        "a busy server sends the page before its data"
      ).not.toContain('aria-busy="true"');

      loaded = text;
    }).toPass();

    await page.waitForFunction(
      (text) =>
        performance.getEntriesByName("first-contentful-paint").length > 0 &&
        document.querySelector("h1")?.textContent === text,
      title
    );

    html.resolve(loaded);

    await expect(page.locator(".started")).toBeVisible();

    await page.getByRole("button", { name: "Dark view" }).click();

    await expect(page.locator('html[data-theme="dark"]')).toBeVisible();

    await expect(page.locator(".flashed")).toBeHidden();
  });
}

test.describe("after an update of Louver", () => {
  test.use({ logsErrors: true });

  test("a person gets the new version when the code of a page is gone", async ({
    page,
    shop: { openFlags },
  }) => {
    await page.route(flagsCode, removeFile);

    await page.reload();

    const isLoadedAgain = page.waitForRequest(isPageLoad);

    await openFlags();

    await isLoadedAgain;

    await page.unroute(flagsCode);

    await expect(page.getByText("25 flags")).toBeVisible();
  });

  test("a page does not load again while a proxy answers for Louver", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    await page.route(flagsCode, removeFile);

    await page.reload();

    await page.route("**/*", async (route) => {
      await route.fulfill({ body: "Bad gateway", status: 502 });
    });

    const isChecked = page.waitForResponse(
      (response) => response.request().method() === "HEAD"
    );

    await openFlags();

    await isChecked;

    const isMissingAgain = page.waitForEvent("console");

    await retry.click();

    await isMissingAgain;

    await expect(problem).toBeVisible();
  });

  test("a page whose code stays away loads again only once", async ({
    page,
    shop: { openFlags, problem, retry },
  }) => {
    const pageLoads: string[] = [];

    await page.route(flagsCode, removeFile);

    await page.reload();

    page.on("request", (request) => {
      if (isPageLoad(request)) {
        pageLoads.push(request.url());
      }
    });

    const isLoadedAgain = page.waitForRequest(isPageLoad);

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

test("the code of the other pages comes once the first page works", async ({
  page,
  shop: { openFlags },
}) => {
  await page.waitForFunction(() =>
    performance
      .getEntriesByType("resource")
      .some(({ name }) => name.includes("/assets/flags-"))
  );

  await page.route(flagsCode, async (route) => {
    await route.abort();
  });

  await openFlags();

  await expect(page.getByText("25 flags")).toBeVisible();
});

test("a person signs in even if the code of the next page never comes", async ({
  installation: { addShop },
  page,
}) => {
  await addShop();

  await page.clock.install();

  await page.route("**/assets/workspace-*.js", async () => {
    await Promise.withResolvers<undefined>().promise;
  });

  await page.goto("/sign-in?next=/projects/kiosk/flags");

  await page.getByLabel("Email").fill(owner.email);

  await page
    .getByLabel("Password", { exact: true })
    .fill(Redacted.value(password));

  const isSignedIn = page.waitForResponse("**/louver/auth/sign-in/email");

  await page.getByRole("button", { name: "Sign in" }).click();

  await isSignedIn;

  await page.clock.fastForward("00:11");

  await page.waitForURL("/projects/kiosk/flags", { waitUntil: "commit" });

  await expect(
    page.getByRole("link", { name: "Skip to content" })
  ).toBeVisible();
});

test("a click before the code is there is not lost", async ({
  page,
  shop: _shop,
}) => {
  const code = Promise.withResolvers<undefined>();

  await page.route("**/assets/*.js", async (route) => {
    await code.promise;

    await route.continue();
  });

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "Dark view" }).click();

  code.resolve(undefined);

  await expect(page.locator('html[data-theme="dark"]')).toBeVisible();
});

test("a click while only the code of the page is missing counts once", async ({
  page,
  shop: _shop,
}) => {
  const code = Promise.withResolvers<undefined>();
  const darkPage = page.locator('html[data-theme="dark"]');

  await page.addInitScript(markStart);

  await page.route(flagsCode, async (route) => {
    await code.promise;

    await route.continue();
  });

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await expect(async () => {
    await page.getByRole("button", { name: "Dark view" }).click();

    await expect(darkPage).toBeVisible();
  }).toPass();

  code.resolve(undefined);

  await expect(page.locator(".started")).toBeVisible();

  await expect(darkPage).toBeVisible();
});

test.describe("with a file that waits for the code", () => {
  test.use({ logsErrors: true });

  test("a click on a page without its code is kept after a click on the menu", async ({
    page,
    shop: _shop,
  }) => {
    const code = Promise.withResolvers<undefined>();
    const addRule = page.getByRole("button", { exact: true, name: "Add rule" });

    await page.route("**/assets/flag-at-*.js", async (route) => {
      await code.promise;

      await route.continue();
    });

    await expect(async () => {
      await page.goto("/projects/kiosk/flags/new-checkout?env=production", {
        waitUntil: "commit",
      });

      await expect(
        addRule,
        "a busy server sends the page before its data"
      ).toBeVisible();
    }).toPass();

    const signOut = page.getByRole("menuitem", { name: "Sign out" });

    await expect(async () => {
      await page.getByRole("button", { name: "First Owner" }).click();

      await expect(signOut).toBeVisible();
    }).toPass();

    await page.keyboard.press("Escape");

    await expect(signOut).toBeHidden();

    await addRule.click();

    code.resolve(undefined);

    await expect(page.getByLabel("Attribute", { exact: true })).toBeVisible();

    await expect(page.getByRole("button", { name: /^Move rule/u })).toHaveCount(
      2
    );
  });
});
