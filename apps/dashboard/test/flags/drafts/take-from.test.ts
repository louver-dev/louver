import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const discard = role("button", { name: "Discard" });

const fromStaging = role("button", { name: "Staging" }).pipe(
  Locator.inside(role("group", { name: "Take over from" }))
);

const signedIn = browserAt(flagPage, withNewCheckout);

layer(signedIn, { buildPerTest: true })(
  "taking over from another environment",
  (it) => {
    it.effect("works again after the server did not answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const problem = Locator.text(
          "This configuration does not load. Try again."
        );

        yield* Ref.set(mood, "gone");

        yield* app.click(fromStaging);

        yield* eventually(app.expect(problem).toExist());

        yield* Ref.set(mood, "well");

        yield* app.click(fromStaging);

        yield* eventually(app.expect(discard).toExist());

        yield* app.expect(problem).toBeAbsent();
      })
    );

    it.effect("says so when the other environment has the same", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const same = Locator.text(
          "Staging already has the same configuration."
        );

        yield* app.click(fromStaging);

        yield* eventually(app.expect(discard).toExist());

        yield* app.expect(same).toBeAbsent();

        yield* app.click(fromStaging);

        yield* eventually(app.expect(same).toExist());

        yield* app.click(discard);

        yield* app.expect(same).toBeAbsent();
      })
    );

    it.effect("works again after the draft was discarded", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(fromStaging);

        yield* eventually(app.expect(discard).toExist());

        yield* app.click(discard);

        yield* app.expect(discard).toBeAbsent();

        yield* app.click(fromStaging);

        yield* eventually(app.expect(discard).toExist());
      })
    );
  }
);
