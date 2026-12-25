import { owner, password } from "@louver/worker/test-app";
import type { Locator, Route } from "@playwright/test";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";

import { test } from "./app.ts";

export interface Shop {
  /** Lets the page of the flags crash, until `repair`: the server gets another question, so the page cannot read the answer. */
  readonly damage: () => Promise<void>;
  readonly openFlags: () => Promise<void>;
  /** The title of a page that cannot show. */
  readonly problem: Locator;
  readonly repair: () => Promise<void>;
  readonly retry: Locator;
}

const live = "**/louver/live/";

const askForEnvironments = async (route: Route) => {
  const call = route.request().postData() ?? "";

  await route.continue({
    postData: Str.replace(call, "flags.watch", "environments.list"),
    url: Str.replace(route.request().url(), "/live/", "/rpc/"),
  });
};

/** A test with a `shop`: the owner is signed in and sees the settings of the project Kiosk. */
export const shopTest = test.extend<{ readonly shop: Shop }>({
  shop: async ({ installation, page }, use) => {
    await installation.addShop();

    await page.request.post("/louver/auth/sign-in/email", {
      data: { email: owner.email, password: Redacted.value(password) },
      headers: { origin: installation.address },
    });

    await page.goto("/projects/kiosk/settings");

    await use({
      damage: async () => {
        await page.route(live, askForEnvironments);
      },
      openFlags: async () => {
        await page.getByRole("link", { exact: true, name: "Flags" }).click();
      },
      problem: page.getByRole("heading", { name: "This page cannot load" }),
      repair: async () => {
        await page.unroute(live);
      },
      retry: page.getByRole("button", { name: "Try again" }),
    });
  },
});
