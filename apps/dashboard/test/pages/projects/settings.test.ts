import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { changeElsewhere } from "../../setup/away.ts";
import { PageLoads, browserAt, openApp } from "../../setup/browser.ts";
import { kiosk, lena, production } from "../../setup/kiosk.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { flagSwitch } from "../../setup/pages/flag-editor.ts";

const { role } = HtmlLocator;

layer(browserAt(flagPage, withNewCheckout))("SettingsPage", (it) => {
  it.effect(
    "forgets the drafts of an environment that somebody else deleted",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const router = yield* Router.Router;

        yield* app.click(flagSwitch);

        yield* router.navigate("/profile");

        yield* changeElsewhere((louver) =>
          louver["environments.delete"]({
            environmentId: production.id,
            projectId: kiosk.id,
          })
        );

        yield* router.navigate("/projects/kiosk/settings?view=members");

        yield* app.expect(role("heading", { name: "Settings" })).toExist();

        yield* app.click(role("button", { name: lena.name }));

        yield* app.click(role("menuitem", { name: "Sign out" }));

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
  );
});
