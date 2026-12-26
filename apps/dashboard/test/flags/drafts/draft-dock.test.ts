import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  released,
  turnOffNewCheckout,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const dialog = role("dialog", { name: "Save in Production?" });
const flagSwitch = role("switch", { name: "The flag is on" });

const currentDraft = Locator.text("Draft").pipe(
  Locator.inside(role("navigation", { name: "Environment" }))
);

const saveDraft = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button("Review change"));

  yield* app.click(button("Save in Production"));
});

const signedIn = browserAt(flagPage, withNewCheckout);

layer(signedIn, { buildPerTest: true })("a draft", (it) => {
  it.effect("is saved after a review, and a save can be undone", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* app.click(button("Review change"));

      yield* app
        .expect(Locator.text("Flag turned off").pipe(Locator.inside(dialog)))
        .toExist();

      yield* app.click(button("Save in Production"));

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(Locator.text("Saved in Production")).toExist();

      yield* eventually(
        app.expect(role("link", { name: "History 3" })).toExist()
      );

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");

      yield* app.click(button("Undo the save"));

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "true");

      yield* saveDraft(app);

      yield* eventually(
        app.expect(role("link", { name: "History 4" })).toExist()
      );
    })
  );

  it.effect("is saved although the answer to the save gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(flagSwitch);

      yield* Ref.set(mood, "mute");

      yield* saveDraft(app);

      yield* eventually(
        app.expect(Locator.text("Saved in Production")).toExist()
      );

      yield* app.expect(button("Undo the save")).toExist();
    })
  );

  it.effect.each(["silent", "strange"] as const)(
    "can be saved again when the server is %s",
    (now) =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(flagSwitch);

        yield* Ref.set(mood, now);

        yield* saveDraft(app);

        yield* TestClock.adjust("30 seconds");

        yield* app
          .expect(
            Locator.text(
              /Your draft is still here\. It may be saved anyway/u
            ).pipe(Locator.inside(dialog))
          )
          .toExist();

        yield* Ref.set(mood, "well");

        yield* app.click(button("Save in Production"));

        yield* app.expect(Locator.text("Saved in Production")).toExist();
      })
  );

  it.effect("keeps an undo when the lost save arrives after it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(flagSwitch);

      yield* Ref.set(mood, "fading");

      yield* saveDraft(app);

      yield* app.click(button("Keep editing"));

      yield* app.click(button("Undo"));

      yield* TestClock.adjust("11 seconds");

      yield* Ref.set(mood, "well");

      yield* turnOffNewCheckout;

      yield* eventually(
        app.expect(role("link", { name: "History 3" })).toExist()
      );

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "true");

      yield* app.expect(button("Review change")).toExist();
    })
  );

  it.effect("keeps the focus near after an undo of the only change", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* app.click(button("Undo"));

      yield* app.expect(button("Undo")).toBeAbsent();

      yield* app.expect(role("region", { name: "Your draft" })).toBeFocused();
    })
  );

  it.effect("has a mark in the list, and asks before the sign-out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* app.expect(currentDraft).toExist();

      yield* app.click(role("button", { name: "Lena Hofmann" }));

      yield* app.click(role("menuitem", { name: "Sign out" }));

      yield* app
        .expect(role("alertdialog", { name: "Sign out with unsaved changes?" }))
        .toExist();
    })
  );
});

layer(signedIn, { buildPerTest: true })("a draft of a deleted flag", (it) => {
  it.effect("is gone too, and the page says so", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* deleteNewCheckout;

      yield* eventually(
        app
          .expect(
            Locator.text(
              "Somebody deleted it. Your unsaved changes to it are gone too."
            )
          )
          .toExist()
      );

      yield* app.click(role("button", { name: "Lena Hofmann" }));

      yield* app.click(role("menuitem", { name: "Sign out" }));

      yield* app.expect(role("alertdialog")).toBeAbsent();
    })
  );
});

const overtaken = browserAt(flagPage, {
  ...withNewCheckout,
  rival: { ...released, targets: [] },
});

layer(overtaken, { buildPerTest: true })(
  "a draft that somebody else overtakes",
  (it) => {
    it.effect("goes on top of what they saved", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* saveDraft(app);

        yield* eventually(
          app
            .expect(
              role("heading", {
                name: "In the meantime, Jonas Öztürk saved a change",
              })
            )
            .toExist()
        );

        yield* app.expect(Locator.text("Person is ann")).toExist();

        yield* app.click(button("Put mine on top"));

        yield* app.expect(Locator.text("Person is ann")).toBeAbsent();

        yield* saveDraft(app);

        yield* app.expect(Locator.text("Saved in Production")).toExist();
      })
    );
  }
);
