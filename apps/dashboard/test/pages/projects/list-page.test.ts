import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

const kinds = [
  { known: "New checkout", type: "flags" },
  { known: "Beta testers", type: "segments" },
];

describe.each(kinds)("the list of $type", ({ known, type }) => {
  layer(browserAt("/profile", withNewCheckout))("from the profile", (it) => {
    it.effect("opens by itself once the server answers again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* leaveFor(`/projects/kiosk/${type}`);

        yield* app.expect(role("button", { name: "Try again" })).toExist();

        yield* Ref.set(mood, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(role("link", { name: known })).toExist();
      })
    );
  });
});
