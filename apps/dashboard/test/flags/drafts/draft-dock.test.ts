import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp, saveDraft } from "#test/setup/browser.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  released,
  saveNewCheckout,
  turnOffNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { currentDraft, flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { role } = HtmlLocator;

const dialog = role("dialog", { name: "Save in Production?" });

const signedIn = browserAt(flagPage, withNewCheckout);

const undoLostSave = Effect.gen(function* () {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* app.click(flagSwitch);

  yield* Ref.set(mood, "fading");

  yield* saveDraft(app);

  yield* Ref.set(mood, "well");

  yield* app.click(button("Keep editing"));

  yield* app.click(button("Undo"));

  return app;
});

layer(signedIn, { buildPerTest: true })("a draft", (it) => {
  it.effect("is saved after a review, and a save can be undone", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* app.expect(currentDraft).toExist();

      yield* app.click(button("Review change"));

      yield* app
        .expect(Locator.text("Flag turned off").pipe(Locator.inside(dialog)))
        .toExist();

      yield* app.click(button("Save in Production"));

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(Locator.text("Saved in Production")).toExist();

      yield* app.expect(currentDraft).toBeAbsent();

      yield* app.expect(role("link", { name: "History 3" })).toExist();

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");

      yield* app.click(button("Undo the save"));

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "true");

      yield* saveDraft(app);

      yield* app.expect(role("link", { name: "History 4" })).toExist();
    })
  );

  it.effect("does not load again after the save", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const calls = yield* ServerCalls;

      yield* app.click(flagSwitch);

      yield* Ref.set(mood, "behind");

      yield* Ref.set(calls, []);

      yield* saveDraft(app);

      yield* app.expect(role("link", { name: "History 3" })).toExist();

      yield* lateAnswer;

      yield* app.expect(Locator.text("Saved in Production")).toExist();

      yield* app.expect(currentDraft).toBeAbsent();

      const all = yield* Ref.get(calls);

      assert.notInclude(all, "flags.getConfig");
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
      const app = yield* undoLostSave;

      yield* TestClock.adjust("11 seconds");

      yield* turnOffNewCheckout;

      yield* app.expect(role("link", { name: "History 3" })).toExist();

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
});

const lostChanges = Locator.text(
  "Somebody deleted it. You cannot save your changes to it any more."
);

layer(signedIn, { buildPerTest: true })("a deleted flag", (it) => {
  it.effect("says that the changes of the person cannot be saved", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* deleteNewCheckout;

      yield* app.expect(lostChanges).toExist();
    })
  );

  it.effect("says nothing of changes after the person discarded them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* app.click(button("Discard"));

      yield* deleteNewCheckout;

      yield* app
        .expect(role("heading", { name: "This flag does not exist" }))
        .toExist();

      yield* app.expect(lostChanges).toBeAbsent();
    })
  );

  it.effect("says nothing of changes after an undo of a lost save", () =>
    Effect.gen(function* () {
      const app = yield* undoLostSave;

      yield* TestClock.adjust("11 seconds");

      yield* deleteNewCheckout;

      yield* app
        .expect(role("heading", { name: "This flag does not exist" }))
        .toExist();

      yield* app.expect(lostChanges).toBeAbsent();
    })
  );
});

const overtaken = {
  ...withNewCheckout,
  rival: { ...released, targets: [] },
};

const inPagesOf = (pageSize: number) =>
  browserAt(flagPage, { ...overtaken, pageSize });

layer(inPagesOf(7), { buildPerTest: true })(
  "a draft that is far behind",
  (it) => {
    it.effect("names only who saved the newest 20 versions", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* saveDraft(app);

        yield* Effect.forEach(
          Arr.range(3, 22),
          (expected) => saveNewCheckout(released, expected),
          { concurrency: 1 }
        );

        yield* app
          .expect(
            role("heading", {
              name: "In the meantime, Lena Hofmann saved a change",
            })
          )
          .toExist();
      })
    );
  }
);

layer(inPagesOf(1), { buildPerTest: true })(
  "a draft that somebody else overtakes",
  (it) => {
    it.effect("names everybody who saved, also with short pages", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* saveDraft(app);

        yield* saveNewCheckout(released, 3);

        yield* app
          .expect(
            role("heading", {
              name: "In the meantime, Lena Hofmann and Jonas Öztürk saved changes",
            })
          )
          .toExist();
      })
    );

    it.effect("goes on top of what they saved", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* saveDraft(app);

        yield* app
          .expect(
            role("heading", {
              name: "In the meantime, Jonas Öztürk saved a change",
            })
          )
          .toExist();

        yield* app.expect(Locator.text("Person is ann")).toExist();

        yield* app.click(button("Put mine on top"));

        yield* app.expect(Locator.text("Person is ann")).toBeAbsent();

        yield* saveDraft(app);

        yield* app.expect(Locator.text("Saved in Production")).toExist();
      })
    );
  }
);
