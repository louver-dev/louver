import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import { changeElsewhere, leaveFor } from "#test/setup/away.ts";
import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, lena, production } from "#test/setup/kiosk.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(role("button", { name: lena.name }));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});

const deletions = [
  {
    remove: asSomebodyElse((louver) =>
      louver["environments.delete"]({
        environmentId: production.id,
        projectId: kiosk.id,
      })
    ),
    what: "environment",
  },
  { remove: deleteNewCheckout, what: "flag" },
];

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "SettingsPage",
  (it) => {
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

          yield* signOut(app);

          assert.deepStrictEqual(loads.all(), ["/sign-in"]);
        })
    );

    it.effect.each(deletions)(
      "forgets the drafts of a deleted $what soon after another visit",
      ({ remove }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const loads = yield* PageLoads;

          yield* app.click(flagSwitch);

          yield* leaveFor("/projects/kiosk/settings?view=members");

          yield* leaveFor(flagPage);

          yield* remove;

          yield* TestHost.settle;

          yield* leaveFor("/projects/kiosk/settings");

          yield* signOut(app);

          assert.deepStrictEqual(loads.all(), ["/sign-in"]);
        })
    );
  }
);
