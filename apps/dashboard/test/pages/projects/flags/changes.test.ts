import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import {
  PageLoads,
  browserAt,
  openApp,
  openAppIn,
} from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { cell } from "#test/setup/pages/by-name.ts";
import {
  arriveInStaging,
  goToStagingOffline,
} from "#test/setup/pages/environment-links.ts";
import { signOut } from "#test/setup/pages/signing-out.ts";
import { english, german } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const list = "/projects/kiosk/flags";
const checkout = role("link", { name: "New checkout" });
const nightCheckout = role("link", { name: "Night checkout" });

layer(browserAt(list, withNewCheckout), { buildPerTest: true })(
  "the list of flags after a change",
  (it) => {
    it.effect("shows a flag of somebody else by itself", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(checkout).toExist();

        yield* createNightCheckout;

        yield* app.expect(nightCheckout).toExist();
      })
    );

    it.effect("shows it after the request for it failed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(checkout).toExist();

        yield* Ref.set(server, "flagless");

        yield* createNightCheckout;

        yield* app.expect(checkout).toExist();

        yield* app.expect(nightCheckout).toBeAbsent();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(nightCheckout).toExist();
      })
    );

    it.effect("names the environment of the flags that it shows", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(cell(/^100% Off/u)).toExist();

        yield* goToStagingOffline(app, list);

        yield* app.expect(cell(/^100% Off/u)).toExist();

        yield* app
          .expect(checkout)
          .toHaveAttribute("href", `${flagPage}?env=production`);

        yield* arriveInStaging(app);

        yield* app.expect(cell("Not configured")).toExist();
      })
    );

    it.effect(
      "has a flag that the person created without a live connection",
      () =>
        Effect.gen(function* () {
          const server = yield* ServerMood;

          yield* Ref.set(server, "deaf");

          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* app.expect(checkout).toExist();

          yield* app.click(role("button", { name: "New flag" }));

          yield* app.type(HtmlLocator.label("Name"), "Night checkout");

          yield* app.click(role("button", { name: "Create flag" }));

          yield* app.expect(role("table")).toBeAbsent();

          yield* router.back;

          yield* app.expect(checkout).toExist();

          yield* app.expect(nightCheckout).toExist();
        })
    );

    it.effect("has the new name of a person", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(role("cell", { name: lena.name })).toExist();

        yield* router.navigate("/profile");

        yield* app.type(HtmlLocator.label("Name"), "Lena Hartwig");

        yield* app.click(role("button", { name: "Save name" }));

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* router.back;

        yield* app.expect(role("cell", { name: "Lena Hartwig" })).toExist();
      })
    );

    it.effect.each([
      ["en", english],
      ["de", german],
    ] as const)(
      "says in %s that it can be old when it never gets a live connection",
      ([language, i18n]) =>
        Effect.gen(function* () {
          const server = yield* ServerMood;

          yield* Ref.set(server, "deaf");

          const app = yield* openAppIn(language);
          const notice = Locator.text(i18n.text("connection.lost"));

          yield* app.expect(checkout).toExist();

          yield* app.expect(notice).toExist();

          yield* Ref.set(server, "well");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(notice).toBeAbsent();
        })
    );
  }
);

layer(browserAt(flagPage, withNewCheckout))(
  "a draft of a flag that somebody else deletes",
  (it) => {
    it.effect("is gone too while the person is at the list", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const router = yield* Router.Router;

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* router.navigate(list);

        yield* app.expect(checkout).toExist();

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(Locator.text("Draft").pipe(Locator.inside(role("table"))))
          .toExist();

        yield* deleteNewCheckout;

        yield* app.expect(checkout).toBeAbsent();

        yield* signOut(app);

        expect(loads.all()).toStrictEqual(["/sign-in"]);
      })
    );
  }
);
