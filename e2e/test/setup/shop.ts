import { owner, password } from "@louver/worker/test-app";
import { expect } from "@playwright/test";
import type { Locator, Page, Route } from "@playwright/test";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { test } from "./app.ts";
import type { Installation } from "./app.ts";

export interface Shop {
  /** Lets the page of the flags crash, until `repair`: the server gets another question, so the page cannot read the answer. */
  readonly damage: () => Promise<void>;
  readonly openFlags: () => Promise<void>;
  /** The title of a page that cannot show. */
  readonly problem: Locator;
  readonly repair: () => Promise<void>;
  readonly retry: Locator;
}

/** The address of all calls but the live ones. `callOf` says which call a request makes. */
export const calls = "**/louver/rpc/";

/** What a request to the server sends. */
export const callOf = (route: Route) => route.request().postData() ?? "";

/** Holds every call that has this `text`, until the test continues it. `call` is the first one. */
export const holdCall = async (page: Pick<Page, "route">, text: string) => {
  const call = Promise.withResolvers<Route>();

  await page.route(calls, async (route) => {
    if (Str.includes(text)(callOf(route))) {
      call.resolve(route);

      return;
    }

    await route.fallback();
  });

  return { call: call.promise };
};

const askForEnvironments = async (route: Route) => {
  await route.continue({
    postData: Str.replace(callOf(route), "flags.page", "environments.list"),
  });
};

/** Sends the form for the sign-in of the owner. WebKit gives a field with `autofocus` the focus when it first draws the page, even if a test types somewhere else already, so this clicks there first: a click waits until the page is drawn. */
export const enterPassword = async (
  page: Pick<Page, "getByLabel" | "getByRole">,
  typed = Redacted.value(password)
) => {
  const email = page.getByLabel("Email");

  await email.click();

  await email.fill(owner.email);

  await page.getByLabel("Password", { exact: true }).fill(typed);

  await page.getByRole("button", { name: "Sign in" }).click();
};

/** Presses an `item` of a `menu` that asks a question, waits until the focus is on "Cancel", and leaves the question with Escape. */
export const escapeQuestion = async (
  page: Pick<Page, "getByRole" | "keyboard">,
  { item, menu }: { readonly item: string; readonly menu: Locator }
) => {
  await menu.click();

  await page.getByRole("menuitem", { name: item }).click();

  await expect(page.getByRole("button", { name: "Cancel" })).toBeFocused();

  await page.keyboard.press("Escape");
};

/** Lets the transitions of `selector` take a minute, so that a test can look at the page meanwhile. */
export const slowDown = async (
  page: Pick<Page, "evaluate">,
  selector: string
) => {
  await page.evaluate(async (rule) => {
    const styles = new CSSStyleSheet();

    await styles.replace(rule);

    document.adoptedStyleSheets = [styles];
  }, `${selector} { transition-duration: 60s !important }`);
};

/** Ends the session right after the next sign-in, while the sign-in page is still on top of the page that opens. */
export const endSessionWhileOpening = async (
  page: Pick<Page, "context" | "evaluate" | "route">
) => {
  await slowDown(page, ".entrance-paper");

  await page.route(
    "**/louver/auth/sign-in/email",
    async (route) => {
      const response = await route.fetch();

      await page.context().clearCookies();

      await route.fulfill({
        body: await response.body(),
        contentType: "application/json",
      });
    },
    { times: 1 }
  );
};

const signIn = async (
  page: Pick<Page, "request">,
  { address }: Pick<Installation, "address">
) => {
  await page.request.post(`${address}/louver/auth/sign-in/email`, {
    data: { email: owner.email, password: Redacted.value(password) },
    headers: { origin: address },
  });
};

/** A test with a `shop`: the owner is signed in and sees the settings of the project Kiosk. The `colleague` is a page in another browser, where the owner is signed in too. `moreFlags` makes the project bigger, and `moreProjects` adds others. */
export const shopTest = test.extend<{
  readonly colleague: Page;
  readonly moreFlags: number;
  readonly moreProjects: number;
  readonly shop: Shop;
}>({
  colleague: async ({ installation, shop: _shop, visitor }, use) => {
    await signIn(visitor, installation);

    await use(visitor);
  },
  moreFlags: [0, { option: true }],
  moreProjects: [0, { option: true }],
  shop: async ({ installation, moreFlags, moreProjects, page }, use) => {
    await installation.addShop({ moreFlags, moreProjects });

    await signIn(page, installation);

    await page.goto("/projects/kiosk/settings");

    await use({
      damage: async () => {
        await page.route(calls, askForEnvironments);
      },
      openFlags: async () => {
        await page.getByRole("link", { exact: true, name: "Flags" }).click();
      },
      problem: page.getByRole("heading", { name: "This page cannot load" }),
      repair: async () => {
        await page.unroute(calls);
      },
      retry: page.getByRole("button", { name: "Try again" }),
    });
  },
});
