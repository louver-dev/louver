import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";

const { label, role } = HtmlLocator;

const save = button("Save name");

const taken = Locator.text(
  "Another environment of this project already has this name."
);

const renameTwice = Effect.fnUntraced(function* (
  first: string,
  slow: "fading" | "late" = "late"
) {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* chooseAction(app, "Staging", "Rename");

  yield* app.type(label("Name"), first);

  yield* Ref.set(mood, slow);

  yield* app.click(save);

  yield* Ref.set(mood, "well");

  yield* app.type(label("Name"), "Canary");

  yield* lateAnswer;

  return app;
});

const renameNext = Effect.fnUntraced(function* ({
  first,
  next,
}: {
  readonly first: string;
  readonly next: string;
}) {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* chooseAction(app, "Staging", "Rename");

  yield* app.type(label("Name"), first);

  yield* closeEarly(app, save);

  yield* TestClock.adjust("5 seconds");

  yield* chooseAction(app, "Production", "Rename");

  yield* app.type(label("Name"), next);

  yield* Ref.set(mood, "late");

  yield* app.click(save);

  yield* Ref.set(mood, "well");

  yield* Effect.addFinalizer(() => lateAnswer);

  yield* TestClock.adjust("6 seconds");

  return app;
});

layer(browserAt("/projects/kiosk/settings", { isSignedIn: true }), {
  buildPerTest: true,
})("the form for another name of an environment", (it) => {
  it.effect("keeps a name that is typed while the server saves one", () =>
    Effect.gen(function* () {
      const app = yield* renameTwice("Preview");

      yield* app.expect(role("row", { name: /^Preview/u })).toExist();

      yield* app.expect(label("Name")).toHaveValue("Canary");

      yield* app.expect(role("dialog", { name: /Preview/u })).toExist();

      yield* app.click(save);

      yield* app.expect(role("row", { name: /^Canary/u })).toExist();

      yield* app.expect(role("dialog")).toBeAbsent();
    })
  );

  it.effect(
    "says what a refused name was for, also before the list knows",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* chooseAction(app, "Staging", "Rename");

        yield* app.type(label("Name"), "Preview");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* app.type(label("Name"), "Production");

        yield* lateAnswer;

        yield* closeEarly(app, save);

        yield* lateAnswer;

        yield* app.expect(Locator.text(/^“Preview” is unchanged\./u)).toExist();
      })
  );

  it.effect("does not say that a name is taken if it has another one now", () =>
    Effect.gen(function* () {
      const app = yield* renameTwice("Production");

      yield* app.expect(save).toHaveAttribute("aria-disabled", false);

      yield* app.expect(taken).toBeAbsent();

      yield* app.expect(label("Name")).toHaveValue("Canary");
    })
  );

  it.effect("says that the server did not answer, also after a change", () =>
    Effect.gen(function* () {
      const app = yield* renameTwice("Preview", "fading");

      yield* app.expect(role("alert")).toHaveText(/^Louver did not answer/u);

      yield* app.expect(label("Name")).toHaveValue("Canary");
    })
  );

  it.effect("waits for its own answer if the next one gets the same name", () =>
    Effect.gen(function* () {
      const app = yield* renameNext({ first: "Preview", next: "Preview" });

      yield* app.expect(role("row", { name: /^Preview/u })).toExist();

      yield* app
        .expect(role("dialog", { name: "Rename Production" }))
        .toExist();

      yield* lateAnswer;

      yield* app.expect(taken).toExist();
    })
  );

  it.effect("does not say why another environment kept its name", () =>
    Effect.gen(function* () {
      const app = yield* renameNext({ first: "Production", next: "Canary" });

      yield* app.expect(Locator.text(/^“Staging” is unchanged\./u)).toExist();

      yield* lateAnswer;

      yield* app.expect(role("row", { name: /^Canary/u })).toExist();
    })
  );
});
