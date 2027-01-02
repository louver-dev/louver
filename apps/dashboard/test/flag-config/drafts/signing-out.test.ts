import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "#test/setup/away.ts";
import {
  PageLoads,
  browserAt,
  openApp,
  saveDraft,
} from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";
import {
  loseDrafts,
  lossOfDrafts,
  signOut,
} from "#test/setup/pages/signing-out.ts";

const { label, role } = HtmlLocator;

const signOutButton = role("button", { name: "Sign out" });

const failure = role("alertdialog", { name: "You are still signed in" });

const doubt = role("alertdialog", {
  name: "Louver does not know if you are signed out",
});

const openProfileWithDraft = Effect.gen(function* () {
  const app = yield* openApp;
  const router = yield* Router.Router;

  yield* app.click(flagSwitch);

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

        yield* app.click(signOutButton);

        yield* app.expect(lossOfDrafts).toExist();

        assert.deepStrictEqual(loads.all(), []);

        yield* app.click(loseDrafts);

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect("does not ask about an empty form for exceptions", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* app.click(role("button", { name: "Add exception" }));

        yield* signOut(app);

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect("asks about an exception that has only a kind", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("button", { name: "Add exception" }));

        yield* app.type(label("Kind"), "company");

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toExist();
      })
    );

    it.effect("asks about keys that the person typed and did not add", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const newKeys = label("Keys");

        yield* app.click(role("button", { name: "Add exception" }));

        yield* app.type(newKeys, "ann, bob");

        yield* visitProfile(app);

        yield* app.expect(newKeys).toHaveValue("ann, bob");

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toExist();
      })
    );

    it.effect("keeps its question when the last draft gets saved", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(flagSwitch);

        yield* app.click(role("button", { name: "Review change" }));

        yield* Ref.set(mood, "late");

        yield* app.click(role("button", { name: "Save in Production" }));

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(Locator.text("Saved in Production")).toExist();

        yield* app.expect(lossOfDrafts).toExist();
      })
    );

    it.effect(
      "asks about a change that the person takes back during a save",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(flagSwitch);

          yield* app.click(role("button", { name: "Review change" }));

          yield* Ref.set(mood, "late");

          yield* app.click(role("button", { name: "Save in Production" }));

          yield* app.click(role("button", { name: "Keep editing" }));

          yield* app.click(role("button", { name: "Undo" }));

          yield* signOut(app);

          yield* app.expect(lossOfDrafts).toExist();
        })
    );

    it.effect(
      "asks about a change that the person takes back after the answer got lost",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(flagSwitch);

          yield* Ref.set(mood, "failing");

          yield* saveDraft(app);

          yield* app.click(role("button", { name: "Keep editing" }));

          yield* app.click(role("button", { name: "Undo" }));

          yield* app.expect(Locator.text("Draft")).toBeAbsent();

          yield* signOut(app);

          yield* app.expect(lossOfDrafts).toExist();
        })
    );

    it.effect("keeps the drafts when the server does not answer", () =>
      Effect.gen(function* () {
        const app = yield* openProfileWithDraft;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.click(signOutButton);

        yield* app.click(loseDrafts);

        yield* app
          .expect(role("alert").pipe(Locator.inside(lossOfDrafts)))
          .toHaveText("Louver does not answer. Try again in a moment.");

        assert.deepStrictEqual(loads.all(), []);
      })
    );

    it.effect("signs out when only the answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "mute");

        yield* signOut(app);

        yield* app.expect(failure).toBeAbsent();

        assert.deepStrictEqual(loads.all(), ["/sign-in"]);
      })
    );

    it.effect.each(["gone", "silent"] as const)(
      "says that it does not know, and tries again, with a %s server",
      (state) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const loads = yield* PageLoads;
          const mood = yield* ServerMood;

          yield* Ref.set(mood, state);

          yield* signOut(app);

          yield* TestClock.adjust("36 seconds");

          yield* app.expect(doubt).toExist();

          yield* app.expect(failure).toBeAbsent();

          yield* Ref.set(mood, "well");

          yield* app.click(signOutButton.pipe(Locator.inside(doubt)));

          assert.deepStrictEqual(loads.all(), ["/sign-in"]);
        })
    );

    it.effect("lets nobody start a draft that would get lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "fading");

        yield* signOut(app);

        yield* app.expect(flagSwitch).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(failure).toExist();

        yield* app.click(role("button", { name: "Cancel" }));

        yield* app.click(flagSwitch);

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toExist();
      })
    );
  }
);
