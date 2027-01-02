import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { leaveFor } from "#test/setup/away.ts";
import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { button, heading, link } from "#test/setup/pages/by-name.ts";
import { signOut } from "#test/setup/pages/signing-out.ts";

const menu = HtmlLocator.role("button", { name: "Menu" });

const menus = [
  ["the menu of a small window", menu],
  ["the menu of the account", button(/^Lena Hofmann/u)],
] as const;

const params = { projectKey: kiosk.key };
const flags = AppRoute.Flags.href({ params });
const signedIn = browserAt(flags, { isSignedIn: true });

layer(signedIn, { buildPerTest: true })("Shell", (it) => {
  it.effect("marks the page that is open", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.expect(link("Flags")).toHaveAttribute("aria-current", "page");

      yield* router.push(AppRoute.Segments({ params }));

      yield* app.expect(heading("Segments")).toExist();

      yield* app
        .expect(link("Segments"))
        .toHaveAttribute("aria-current", "page");

      yield* app.expect(link("Flags")).toHaveAttribute("aria-current", false);

      yield* router.push(AppRoute.Users());

      yield* app.expect(link("Users")).toHaveAttribute("aria-current", "page");
    })
  );

  it.effect("closes the menu of a small window on the next page", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(menu);

      yield* app.expect(menu).toHaveAttribute("aria-expanded", "true");

      yield* router.push(AppRoute.Settings({ params }));

      yield* app.expect(heading("Settings")).toExist();

      yield* app.expect(menu).toHaveAttribute("aria-expanded", "false");
    })
  );

  it.effect.each(menus)(
    "has %s closed after Back on the same page",
    ([, opener]) =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* leaveFor(`${flags}#content`);

        yield* app.click(opener);

        yield* app.expect(opener).toHaveAttribute("aria-expanded", "true");

        yield* router.back;

        yield* app.expect(opener).toHaveAttribute("aria-expanded", "false");
      })
  );

  it.effect.each(menus)(
    "has %s closed after Back from outside the workspace",
    ([, opener]) =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(opener);

        yield* app.expect(opener).toHaveAttribute("aria-expanded", "true");

        yield* leaveFor("/old-bookmark");

        yield* app.expect(opener).toBeAbsent();

        yield* router.back;

        yield* app.expect(opener).toHaveAttribute("aria-expanded", "false");
      })
  );

  it.effect("leads past the navigation", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(link("Skip to content"));

      yield* app.expect(HtmlLocator.role("main")).toBeFocused();
    })
  );

  it.effect("signs out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const loads = yield* PageLoads;

      yield* signOut(app);

      assert.deepStrictEqual(loads.all(), ["/sign-in"]);
    })
  );
});
