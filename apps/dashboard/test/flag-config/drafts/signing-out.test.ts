import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { PageLoads, browserAt, openApp } from "../../setup/browser.ts";
import { lena } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const account = role("button", { name: lena.name });
const signOut = role("button", { name: "Sign out" });

const lossOfDrafts = role("alertdialog", {
  name: "Sign out with unsaved changes?",
});

const failure = role("alertdialog", { name: "You are still signed in" });

const openProfileWithDraft = Effect.gen(function* () {
  const app = yield* openApp;
  const router = yield* Router.Router;

  yield* app.click(role("switch", { name: "The flag is on" }));

  yield* router.navigate("/profile");

  return app;
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "SigningOut",
  (it) => {
    it.effect("asks about the drafts on the profile too", () =>
      Effect.gen(function* () {
        const app = yield* openProfileWithDraft;
        const loads = yield* PageLoads;

        yield* app.click(signOut);

        yield* app.expect(lossOfDrafts).toExist();

        assert.deepStrictEqual(loads.all(), []);

        yield* app.click(role("button", { name: "Sign out and lose drafts" }));

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect("keeps its question when the last draft gets saved", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* app.click(role("button", { name: "Review change" }));

        yield* Ref.set(yield* ServerMood, "late");

        yield* app.click(role("button", { name: "Save in Production" }));

        yield* app.click(account);

        yield* app.click(role("menuitem", { name: "Sign out" }));

        yield* app.expect(lossOfDrafts).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(Locator.text("Saved in Production")).toExist();

        yield* app.expect(lossOfDrafts).toExist();
      })
    );

    it.effect("keeps the drafts when the server does not answer", () =>
      Effect.gen(function* () {
        const app = yield* openProfileWithDraft;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.click(signOut);

        yield* app.click(role("button", { name: "Sign out and lose drafts" }));

        yield* app
          .expect(role("alert").pipe(Locator.inside(lossOfDrafts)))
          .toHaveText("Louver does not answer. Try again in a moment.");

        assert.deepStrictEqual(loads.all(), []);
      })
    );

    it.effect("says that it did not work, and tries again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.click(account);

        yield* app.click(role("menuitem", { name: "Sign out" }));

        yield* app.expect(failure).toExist();

        yield* Ref.set(mood, "well");

        yield* app.click(signOut.pipe(Locator.inside(failure)));

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect("asks about a draft from after the first try", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "fading");

        yield* app.click(account);

        yield* app.click(role("menuitem", { name: "Sign out" }));

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* TestClock.adjust("11 seconds");

        yield* Ref.set(mood, "well");

        yield* app.click(signOut.pipe(Locator.inside(failure)));

        yield* app.expect(lossOfDrafts).toExist();

        assert.deepStrictEqual(loads.all(), []);

        yield* app.click(role("button", { name: "Sign out and lose drafts" }));

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect("can be tried again after the server did not answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "silent");

        yield* app.click(account);

        yield* app.click(role("menuitem", { name: "Sign out" }));

        yield* TestClock.adjust("31 seconds");

        yield* Ref.set(mood, "well");

        yield* app.click(signOut.pipe(Locator.inside(failure)));

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );
  }
);
