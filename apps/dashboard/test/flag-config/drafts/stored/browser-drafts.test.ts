import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";
import * as TestHost from "effect/ui/testing/TestHost";

import { AppRoute } from "#dashboard/routes.ts";
import { browserStorage } from "#test/flag-config/browser-storage.ts";
import { storedDrafts } from "#test/flag-config/stored-drafts.ts";
import { browserAt, openApp, openTab } from "#test/setup/browser.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";

const openSignIn = openTab(AppRoute.SignIn.href()).pipe(
  Effect.andThen(TestHost.settle),
  Effect.scoped
);

layer(Layer.mergeAll(browserAt(flagPage, withNewCheckout), browserStorage()))(
  "a draft of somebody who does not come back",
  (it) => {
    it.effect(
      "goes away at the sign-in after 30 days, also if nobody signs in",
      () =>
        Effect.gen(function* () {
          yield* openApp.pipe(
            Effect.flatMap((app) => app.click(flagSwitch)),
            Effect.scoped
          );

          yield* TestClock.adjust("29 days");

          yield* openSignIn;

          const afterTwentyNineDays = yield* storedDrafts;

          yield* TestClock.adjust("2 days");

          yield* openSignIn;

          const afterThirtyOneDays = yield* storedDrafts;

          assert.deepStrictEqual(
            [afterTwentyNineDays.length, afterThirtyOneDays],
            [1, []]
          );
        })
    );
  }
);
