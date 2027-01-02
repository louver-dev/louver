import type { Page, Route } from "@playwright/test";
import * as Str from "effect/String";

import { shopTest } from "./shop.ts";

/** The code of the page with the flags. */
export const flagsCode = "**/assets/flags-*.js";

const sendCode = async (route: Route) => {
  await route.continue();
};

/** Holds the `files` with code back, until the caller calls the result. Then each file gets its `answer`. */
export const holdCode = async (
  page: Pick<Page, "route">,
  files = "**/assets/*.js",
  answer = sendCode
) => {
  const code = Promise.withResolvers<undefined>();

  await page.route(files, async (route) => {
    await code.promise;

    await answer(route);
  });

  return () => {
    code.resolve(undefined);
  };
};

/** Lets the `files` with code fail right after the person leaves the page. Safari still runs the code that waits for them, when the next page is there already. That needs an `import()` that fails, because an error alone comes too early, and a `page` that has not loaded the `files` before, such as `colleague`. */
export const failAfterLeaving = async (
  page: Pick<Page, "route">,
  files: string
) => {
  await page.route(files, async (route) => {
    await route.fulfill({
      body: `
        await new Promise((leave) => { addEventListener("pagehide", leave); });
        await import("/assets/removed.js");
      `,
      contentType: "text/javascript",
    });
  });
};

/** Remembers in the tab whether a page says that it cannot load, also after the next page is there. */
export const watchForProblem = async (page: Pick<Page, "addInitScript">) => {
  await page.addInitScript(() => {
    new MutationObserver(() => {
      for (const { textContent } of document.querySelectorAll("h1, h2")) {
        if (textContent === "This page cannot load") {
          sessionStorage.setItem("problem", location.pathname);
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
};

const noteStart = () => {
  addEventListener("louver:ready", () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.classList.add("started");
      });
    });
  });
};

/** Gives the document the class `started` as soon as the code of the page works. */
export const markStart = async (page: Pick<Page, "addInitScript">) => {
  await page.addInitScript(noteStart);
};

/** Waits until the code of the page works, in a tab with `markStart`. */
export const waitForStart = async (page: Pick<Page, "waitForFunction">) => {
  await page.waitForFunction(() =>
    document.documentElement.matches(".started")
  );
};

/** Opens the `address`, and waits until the code of the page works. A key that a test presses before that gets lost. */
export const visit = async (
  page: Pick<Page, "addInitScript" | "goto" | "waitForFunction">,
  address: string
) => {
  await markStart(page);

  await page.goto(address);

  await waitForStart(page);
};

/** Loads the page again, and waits until its code works. Back does not give the focus before that. */
export const reload = async (
  page: Pick<Page, "addInitScript" | "reload" | "waitForFunction">
) => {
  await markStart(page);

  await page.reload();

  await waitForStart(page);
};

/** Opens the flags of the kiosk while the `files` with code hang, until the caller calls the result. The document gets the class `started` as soon as the code of the page works. */
export const openWithoutCode = async (
  page: Pick<Page, "addInitScript" | "goto" | "route">,
  files?: string
) => {
  await markStart(page);

  const loadCode = await holdCode(page, files);

  await page.goto("/projects/kiosk/flags", { waitUntil: "commit" });

  return loadCode;
};

const removeFile = async (route: Route) => {
  await route.continue({
    url: new URL("/assets/removed.js", route.request().url()).href,
  });
};

/** A `shopTest` in which the code of the flags is gone from the server, also for the first page. */
export const updatedTest = shopTest.extend({
  page: async ({ page }, use) => {
    await page.route(flagsCode, removeFile);

    await use(page);
  },
});

/** Gives every page that loads from now on the names of a newer version. */
export const updateAgain = async (page: Pick<Page, "route">) => {
  await page.route("**/projects/**", async (route) => {
    const response = await route.fetch();

    const html = await response.text();

    await route.fulfill({
      body: Str.replace(
        '{"imports":{',
        '{"imports":{"/assets/newer.js":"/assets/newer-1.js",'
      )(html),
      response,
    });
  });
};
