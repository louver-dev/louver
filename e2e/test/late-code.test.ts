import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Page, Request, Route } from "@playwright/test";
import * as Arr from "effect/Array";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { shopTest as test } from "./setup/shop.ts";

const flagsCode = "**/assets/flags-*.js";

const isPageLoad = (request: Request) => request.resourceType() === "document";

const markStart = () => {
  addEventListener("louver:ready", () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.add("started");
      });
    });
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
  await expect
    .poll(async () =>
      Arr.map(await page.requests(), (request) => request.url())
    )
    .toContainEqual(expect.stringContaining("/assets/flags-"));

  await page.route(flagsCode, async (route) => {
    await route.abort();
  });

  await openFlags();

  await expect(page.getByText("25 flags")).toBeVisible();
});

test("a user can go on in an open menu when the next page arrives", async ({
  page,
  shop: { openFlags },
}) => {
  const code = Promise.withResolvers<undefined>();

  await page.route(flagsCode, async (route) => {
    await code.promise;

    await route.continue();
  });

  await page.reload();

  await openFlags();

  await page.getByRole("button", { name: "Project Kiosk" }).click();

  await expect(
    page.getByRole("menuitem", { name: "New project" })
  ).toBeVisible();

  code.resolve(undefined);

  await expect(page.getByText("25 flags")).toBeVisible();

  await page.keyboard.press("End");

  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/new-project");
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

const holdCode = async (page: Pick<Page, "route">, files: string) => {
  const code = Promise.withResolvers<undefined>();

  await page.route(files, async (route) => {
    await code.promise;

    await route.continue();
  });

  return () => {
    code.resolve(undefined);
  };
};

test("a click before the code is there is not lost", async ({
  page,
  shop: _shop,
}) => {
  const loadCode = await holdCode(page, "**/assets/*.js");

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "Dark view" }).click();

  loadCode();

  await expect(page.locator('html[data-theme="dark"]')).toBeVisible();
});

test("a menu opens that a person chose before the code is there", async ({
  page,
  shop: _shop,
}) => {
  const loadCode = await holdCode(page, "**/assets/*.js");

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "First Owner" }).click();

  loadCode();

  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
});

test("the navigation works while the code of the page hangs, and a click counts once", async ({
  page,
  shop: _shop,
}) => {
  await page.addInitScript(markStart);

  const loadCode = await holdCode(page, flagsCode);

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "Dark view" }).click();

  const dark = page.locator('html[data-theme="dark"]');

  await expect(dark).toBeVisible();

  loadCode();

  await expect(page.locator(".started")).toBeVisible();

  await expect(dark).toBeVisible();
});

test("a click counts whose press was before the start and whose release was after it", async ({
  page,
  shop: _shop,
}) => {
  await page.addInitScript(markStart);

  const loadCode = await holdCode(page, "**/assets/*.js");

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "First Owner" }).hover();

  await page.mouse.down();

  loadCode();

  await expect(page.locator(".started")).toBeVisible();

  await page.mouse.up();

  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
});

test("an early click is forgotten when the person clicks somewhere else", async ({
  page,
  shop: _shop,
}) => {
  await page.addInitScript(markStart);

  const loadCode = await holdCode(page, "**/assets/*.js");

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  await page.getByRole("button", { name: "Dark view" }).click();

  await page.getByRole("heading", { level: 1 }).click();

  loadCode();

  await expect(page.locator(".started")).toBeVisible();

  await expect(page.getByRole("button", { name: "Dark view" })).toBeVisible();
});
