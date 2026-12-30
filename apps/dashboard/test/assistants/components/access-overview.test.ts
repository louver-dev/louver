import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const connected = HtmlLocator.role("region", { name: "Connected" });

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "AccessOverview",
  (it) => {
    it.effect("says that the assistants load, and then why they do not", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "silent");

        yield* router.navigate("/assistants");

        yield* app
          .expect(Locator.text("Loading").pipe(Locator.inside(connected)))
          .toExist();

        yield* TestClock.adjust("31 seconds");

        yield* app
          .expect(HtmlLocator.role("alert").pipe(Locator.inside(connected)))
          .toHaveText("Louver does not answer. Try again in a moment.");
      })
    );
  }
);
