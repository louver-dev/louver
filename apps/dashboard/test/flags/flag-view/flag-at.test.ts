import { layer } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "#test/setup/away.ts";
import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { kiosk, staging } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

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

const createCanary = asSomebodyElse((louver) =>
  louver["environments.create"]({
    key: EntityKeySchema.make("canary"),
    name: NameSchema.make("Canary"),
    projectId: kiosk.id,
  })
);

const tab = (name: string) =>
  role("link", { name: new RegExp(`^${name}`, "u") });

layer(browserAt(`${flagPage}?env=staging`, withNewCheckout))(
  "a flag on an open page while somebody changes the environments",
  (it) => {
    it.effect("can be seen in the new one, and not in a deleted one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(tab("Staging")).toExist();

        yield* createCanary;

        yield* app.expect(tab("Canary")).toExist();

        yield* asSomebodyElse((louver) =>
          louver["environments.delete"]({
            environmentId: staging.id,
            projectId: kiosk.id,
          })
        );

        yield* app
          .expect(role("heading", { name: "This environment does not exist" }))
          .toExist();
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
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "placeless");

        yield* createCanary;

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(tab("Staging")).toExist();

        yield* app.expect(tab("Canary")).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(tab("Canary")).toExist();
      })
    );
  }
);
