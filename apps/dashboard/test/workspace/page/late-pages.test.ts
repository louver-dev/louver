import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  flagPage,
  goToNightCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

layer(browserAt("/projects/kiosk/flags", withNewCheckout), {
  buildPerTest: true,
})("a link to a flag", (it) => {
  it.effect("loads the flag before the person presses it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* router.intent(flagPage);

      yield* TestHost.settle;

      yield* Ref.set(mood, "flagless");

      yield* router.navigate(flagPage);

      yield* app.expect(role("heading", { name: "New checkout" })).toExist();
    })
  );

  it.effect("does not call a flag missing that somebody created since", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const missing = role("heading", { name: "This flag does not exist" });

      yield* goToNightCheckout;

      yield* app.expect(missing).toExist();

      yield* leaveFor("/profile");

      yield* createNightCheckout;

      yield* Ref.set(mood, "late");

      yield* goToNightCheckout;

      yield* TestHost.settle;

      yield* app.expect(missing).toBeAbsent();
    })
  );

  it.effect.each(["flagless", "gone"] as const)(
    "loads the flag again on a press after the server was %s",
    (trouble) =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* app.expect(role("button", { name: "New flag" })).toExist();

        yield* Ref.set(mood, trouble);

        yield* router.intent(flagPage);

        yield* TestHost.settle;

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("2 seconds");

        yield* router.navigate(flagPage);

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();
      })
  );
});
