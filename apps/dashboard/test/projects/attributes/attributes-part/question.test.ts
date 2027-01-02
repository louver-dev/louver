import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { staging } from "#test/setup/kiosk.ts";
import { attributesOf } from "#test/setup/louver/rules/attributes.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary, deleteEnvironment } from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";

const { role } = HtmlLocator;

const plan = { attribute: "plan", kind: "user", types: [], values: ["pro"] };

const tier = { ...plan, attribute: "tier" };
const described = attributesOf([plan, tier]);

const gone = Locator.text("“tier” is not in this list any more.");

const problem = role("alert").pipe(Locator.inside(role("alertdialog")));

layer(
  browserAt("/projects/kiosk/settings?view=attributes", {
    attributes: described,
    isSignedIn: true,
  }),
  { buildPerTest: true }
)("the question before an attribute is deleted", (it) => {
  it.effect("does not show the next one that the last answer was lost", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(button("Delete: tier (user)"));

      yield* Ref.set(mood, "mute");

      yield* app.click(button("Delete"));

      yield* app.expect(gone).toExist();

      yield* app.click(button("Delete: plan (user)"));

      yield* app.expect(problem).toHaveText("");
    })
  );

  it.effect("closes when somebody else deleted it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* Ref.set(described, [plan, tier]);

      yield* createCanary;

      yield* app.click(button("Delete: tier (user)"));

      yield* Ref.set(described, [plan]);

      yield* deleteEnvironment(staging.id);

      yield* app.expect(gone).toExist();

      yield* app.expect(heading("Attributes 1")).toBeFocused();
    })
  );
});
