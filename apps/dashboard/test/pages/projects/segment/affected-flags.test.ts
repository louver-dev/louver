import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { addKeys, browserAt, openApp } from "#test/setup/browser.ts";
import { production } from "#test/setup/kiosk.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const review = role("dialog", { name: "Save in Production?" });
const page = "/projects/kiosk/segments/beta";

const reviewed = Ref.makeUnsafe<Uses>([
  { environmentId: production.id, flagId: flagOf(1).id },
]);

layer(browserAt(page, { ...withNewCheckout, usesNow: reviewed }))(
  "the review of a segment whose newest flags do not load",
  (it) => {
    it.effect("does not name the ones from before", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const flag = role("link", { name: "New checkout" }).pipe(
          Locator.inside(review)
        );

        yield* addKeys(app, "ann");

        yield* app.click(button("Review change"));

        yield* app.expect(flag).toExist();

        yield* Ref.set(reviewed, []);

        yield* Ref.set(mood, "flagless");

        yield* describeNewCheckout("Does not use the segment any more.");

        yield* app
          .expect(Locator.text(/could not load which flags/u))
          .toExist();

        yield* app.expect(flag).toBeAbsent();
      })
    );
  }
);
