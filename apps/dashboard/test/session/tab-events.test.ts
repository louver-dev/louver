import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });

layer(browserAt(`${flagPage}?env=staging`, withNewCheckout))(
  "a draft in an environment that the person deletes",
  (it) => {
    it.effect("goes away at once, also when the person has left by then", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(flagSwitch);

        yield* router.navigate("/projects/kiosk/settings");

        yield* chooseAction(app, "Staging", "Delete");

        yield* app.type(label("Enter staging to delete it"), "staging");

        yield* closeEarly(app, button("Delete environment"));

        yield* router.navigate("/profile");

        yield* lateAnswer;

        yield* app.click(button("Sign out"));

        const { all } = yield* PageLoads;

        assert.deepStrictEqual(all(), ["/sign-in"]);
      })
    );
  }
);
