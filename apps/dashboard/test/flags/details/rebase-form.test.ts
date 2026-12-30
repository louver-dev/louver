import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import type { Mood } from "../../setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  withNewCheckout,
} from "../../setup/new-checkout.ts";
import { detailsForm } from "../../setup/pages/details-form.ts";

const { role } = HtmlLocator;

const cancel = role("button", { name: "Cancel" });

const { description, dialog, error, name, news, open, save } = detailsForm;

const newName = "One-page checkout";
const title = role("heading", { name: newName });

const loseFlag = Effect.gen(function* () {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "flagless");

  yield* TestClock.adjust("1 minute");
});

const findFlag = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "well");

  yield* TestClock.adjust("1 minute");

  yield* app.expect(title).toExist();
});

const saveNewName = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  moodAtSave: Mood
) {
  const mood = yield* ServerMood;

  yield* app.click(open);

  yield* app.type(name, newName);

  yield* Ref.set(mood, moodAtSave);

  yield* app.click(save);
});

const theirs = "Pay on one page.";

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the form for the details of a flag when a save arrives",
  (it) => {
    it.effect("are still being saved when the person opens them again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveNewName(app, "late");

        yield* app.click(cancel);

        yield* app.expect(dialog).toBeAbsent();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* app.type(description, "Typed after that");

        yield* TestClock.adjust("11 seconds");

        yield* app
          .expect(news)
          .toHaveText(
            "Saved, except for what you have changed since then. Save again to keep it."
          );

        yield* app.expect(description).toHaveValue("Typed after that");
      })
    );

    it.effect("say nothing when the answer gets lost after that", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveNewName(app, "mumbling");

        yield* app.expect(dialog).toBeAbsent();

        yield* lateAnswer;

        yield* app.expect(title).toExist();

        yield* app
          .expect(Locator.text(/^Louver did not confirm/u))
          .toBeAbsent();
      })
    );

    it.effect("stay up to date while the flag does not load", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseFlag;

        yield* saveNewName(app, "flagless");

        yield* app.expect(dialog).toBeAbsent();

        yield* app.expect(title).toBeAbsent();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findFlag(app);

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("stay open when the flag loads some time after a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* loseFlag;

        yield* saveNewName(app, "late");

        yield* Ref.set(mood, "flagless");

        yield* app.click(cancel);

        yield* TestClock.adjust("11 seconds");

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findFlag(app);

        yield* app.expect(dialog).toExist();

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("forget the error about a save that worked after all", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseFlag;

        yield* saveNewName(app, "speechless");

        yield* app.expect(error).toExist();

        yield* app.click(cancel);

        yield* findFlag(app);

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* app.expect(error).toBeAbsent();
      })
    );

    it.effect("take over a save that arrives after the person cancelled", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseFlag;

        yield* saveNewName(app, "speechless");

        yield* app.expect(error).toExist();

        yield* app.type(name, "Never mind");

        yield* app.click(cancel);

        yield* app.click(open);

        yield* app.expect(name).toHaveValue("New checkout");

        yield* findFlag(app);

        yield* app.expect(name).toHaveValue(newName);
      })
    );

    it.effect("keep what somebody else saved before the person cancelled", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* saveNewName(app, "gone");

        yield* app.expect(error).toExist();

        yield* Ref.set(mood, "well");

        yield* describeNewCheckout(theirs);

        yield* TestClock.adjust("1 minute");

        yield* app.expect(description).toHaveValue(theirs);

        yield* app.click(cancel);

        yield* app.click(open);

        yield* app.expect(description).toHaveValue(theirs);

        yield* app.expect(name).toHaveValue("New checkout");
      })
    );
  }
);
