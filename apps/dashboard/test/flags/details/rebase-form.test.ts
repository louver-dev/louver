import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import type { Mood } from "../../setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const cancel = role("button", { name: "Cancel" });
const description = label("Description", { exact: false });
const dialog = role("dialog", { name: "Edit details" });
const error = role("alert").pipe(Locator.inside(dialog));
const name = label("Name");
const news = role("status").pipe(Locator.inside(dialog));
const open = role("button", { name: "Edit details" });
const save = role("button", { name: "Save details" });

const newName = "One-page checkout";
const title = role("heading", { name: newName });

const loseLiveList = Effect.gen(function* () {
  yield* Ref.set(yield* ServerMood, "deaf");

  yield* TestClock.adjust("1 minute");
});

const findLiveList = Effect.gen(function* () {
  yield* Ref.set(yield* ServerMood, "well");

  yield* TestClock.adjust("1 minute");
});

const saveNewName = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  mood: Mood
) {
  yield* app.click(open);

  yield* app.type(name, newName);

  yield* Ref.set(yield* ServerMood, mood);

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

        yield* eventually(
          app
            .expect(news)
            .toHaveText(
              "Saved, except for what you have changed since then. Save again to keep it."
            )
        );

        yield* app.expect(description).toHaveValue("Typed after that");
      })
    );

    it.effect("stay up to date while the live list is behind", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "deaf");

        yield* eventually(app.expect(dialog).toBeAbsent());

        yield* app.expect(title).toBeAbsent();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("stay open when the live list catches up after a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "late");

        yield* Ref.set(yield* ServerMood, "deaf");

        yield* app.click(cancel);

        yield* TestClock.adjust("11 seconds");

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(dialog).toExist();

        yield* app.expect(news).toHaveText("");
      })
    );

    it.effect("forget the error about a save that worked after all", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "mute");

        yield* eventually(app.expect(error).toExist());

        yield* app.click(cancel);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.click(open);

        yield* app.expect(name).toHaveValue(newName);

        yield* app.expect(error).toBeAbsent();
      })
    );

    it.effect("know a save that arrives after the person cancelled", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* loseLiveList;

        yield* saveNewName(app, "mute");

        yield* eventually(app.expect(error).toExist());

        yield* app.type(name, "Never mind");

        yield* app.click(cancel);

        yield* app.click(open);

        yield* findLiveList;

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(dialog).toBeAbsent();
      })
    );

    it.effect("keep what somebody else saved before the person cancelled", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveNewName(app, "gone");

        yield* eventually(app.expect(error).toExist());

        yield* Ref.set(yield* ServerMood, "well");

        yield* describeNewCheckout(theirs);

        yield* TestClock.adjust("1 minute");

        yield* eventually(app.expect(description).toHaveValue(theirs));

        yield* app.click(cancel);

        yield* app.click(open);

        yield* app.expect(description).toHaveValue(theirs);

        yield* app.click(save);

        yield* eventually(app.expect(title).toExist());

        yield* app.expect(Locator.text(theirs)).toExist();
      })
    );
  }
);
