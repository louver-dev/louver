import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "../../setup/away.ts";
import { browserAt, goToAuditLog, openApp } from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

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
