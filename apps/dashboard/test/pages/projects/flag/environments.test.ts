import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "#test/setup/away.ts";
import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import {
  createAndFindCanary,
  createAndFindCanaryLater,
} from "#test/setup/pages/environment-links.ts";

const { role } = HtmlLocator;

layer(browserAt(flagPage, withNewCheckout))(
  "a flag that a person comes back to and whose project the server refuses",
  (it) => {
    it.effect(
      "closes the question about its delete, and does not say that it connects again",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;
          const question = role("dialog", { name: /New checkout/u });

          yield* goToAuditLog(kiosk);

          yield* app.expect(role("heading", { name: "Audit log" })).toExist();

          yield* router.back;

          yield* app.click(role("button", { name: "Delete" }));

          yield* app.expect(question).toExist();

          yield* loseAccess;

          yield* app.expect(question).toBeAbsent();

          yield* app.expect(role("button", { name: "Try again" })).toExist();

          yield* TestClock.adjust("5 seconds");

          yield* app
            .expect(Locator.text("Connection lost.", { exact: false }))
            .toBeAbsent();
        })
    );
  }
);

layer(browserAt(`${flagPage}?env=staging`, withNewCheckout))(
  "a flag on an open page while somebody creates an environment",
  (it) => {
    it.effect("can be seen there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createAndFindCanary(app);
      })
    );
  }
);

layer(browserAt(flagPage, withNewCheckout))(
  "a flag on an open page whose new environments do not load",
  (it) => {
    it.effect("can be seen there soon after they load again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createAndFindCanaryLater(app);
      })
    );
  }
);
