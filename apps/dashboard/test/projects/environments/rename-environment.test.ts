import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { returnLater } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { kiosk, staging } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const save = button("Save name");

const taken = Locator.text(
  "Another environment of this project already has this name."
);

const unchanged = Locator.text(/^“Staging” is unchanged\./u);

const renameTo = (name: string) =>
  asSomebodyElse((louver) =>
    louver["environments.rename"]({
      name: NameSchema.make(name),
      environmentId: staging.id,
      projectId: kiosk.id,
    })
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

const saveUnheard = Effect.gen(function* () {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* TestClock.adjust("10 minutes");

  yield* chooseAction(app, "Staging", "Rename");

  yield* app.type(label("Name"), "Preview");

  yield* Effect.addFinalizer(() => lateAnswer);

  yield* Ref.set(mood, "behind");

  yield* app.click(save);

  yield* Ref.set(mood, "well");

  yield* app.click(button("Cancel"));

  return app;
});

const openAgain = Effect.fnUntraced(function* (first: string) {
  const app = yield* openApp;

  yield* chooseAction(app, "Staging", "Rename");

  yield* app.type(label("Name"), first);

  yield* closeEarly(app, save);

  yield* chooseAction(app, "Staging", "Rename");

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

  it.effect("opens again with the name that is saved meanwhile", () =>
    Effect.gen(function* () {
      const app = yield* openAgain("Preview");

      yield* app.expect(role("dialog", { name: "Rename Staging" })).toExist();

      yield* lateAnswer;

      yield* app.expect(role("dialog", { name: "Rename Preview" })).toExist();

      yield* app.expect(label("Name")).toHaveValue("Preview");
    })
  );

  it.effect("knows the saved name, also if the list does not load", () =>
    Effect.gen(function* () {
      const app = yield* openAgain("Preview");
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "placeless");

      yield* lateAnswer;

      yield* app.expect(role("dialog", { name: "Rename Preview" })).toExist();

      yield* app.expect(label("Name")).toHaveValue("Preview");
    })
  );

  it.effect("keeps what a person typed after it opened again", () =>
    Effect.gen(function* () {
      const app = yield* openAgain("Preview");

      yield* app.type(label("Name"), "Canary");

      yield* lateAnswer;

      yield* app.expect(role("dialog", { name: "Rename Preview" })).toExist();

      yield* app.expect(label("Name")).toHaveValue("Canary");
    })
  );

  it.effect("keeps what it sent if somebody else saves a name meanwhile", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* chooseAction(app, "Staging", "Rename");

      yield* app.type(label("Name"), "Preview");

      yield* TestClock.adjust("10 minutes");

      yield* Ref.set(mood, "late");

      yield* app.click(save);

      yield* Ref.set(mood, "well");

      yield* Effect.addFinalizer(() => lateAnswer);

      yield* renameTo("Canary");

      yield* comeBack;

      yield* app.expect(role("dialog", { name: "Rename Canary" })).toExist();

      yield* app.expect(save).toHaveAttribute("aria-disabled", "true");

      yield* app.expect(label("Name")).toHaveValue("Preview");
    })
  );

  it.effect.each([
    { newest: "Canary", says: "a newer name" },
    { newest: "Staging", says: "the old name, which somebody gave back," },
  ])("keeps $says when a late answer comes", ({ newest }) =>
    Effect.gen(function* () {
      const app = yield* saveUnheard;
      const mood = yield* ServerMood;

      yield* chooseAction(app, "Staging", "Rename");

      yield* renameTo(newest);

      yield* comeBack;

      yield* Ref.set(mood, "late");

      yield* lateAnswer;

      yield* app.click(save);

      yield* app.expect(role("dialog")).toBeAbsent();

      yield* lateAnswer;

      yield* chooseAction(app, newest, "Rename");

      yield* app.expect(role("dialog", { name: `Rename ${newest}` })).toExist();

      yield* app.expect(label("Name")).toHaveValue(newest);
    })
  );

  it.effect("knows its own name again if the list does not load after it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* TestClock.adjust("10 minutes");

      yield* chooseAction(app, "Staging", "Rename");

      yield* app.type(label("Name"), "Preview");

      yield* Ref.set(mood, "late");

      yield* app.click(save);

      yield* Ref.set(mood, "well");

      yield* Effect.addFinalizer(() => lateAnswer);

      yield* app.type(label("Name"), "Canary");

      yield* renameTo("Canary");

      yield* comeBack;

      yield* app.expect(role("dialog", { name: "Rename Canary" })).toExist();

      yield* Ref.set(mood, "placeless");

      yield* lateAnswer;

      yield* app.expect(role("dialog", { name: "Rename Preview" })).toExist();

      yield* app.expect(label("Name")).toHaveValue("Canary");
    })
  );

  it.effect("sends a name that a late answer brings while it is typed", () =>
    Effect.gen(function* () {
      const app = yield* saveUnheard;
      const mood = yield* ServerMood;

      yield* renameTo("Canary");

      yield* comeBack;

      yield* chooseAction(app, "Canary", "Rename");

      yield* app.type(label("Name"), "Preview");

      yield* Ref.set(mood, "late");

      yield* lateAnswer;

      yield* Ref.set(mood, "well");

      yield* app.click(save);

      yield* returnLater;

      yield* app.expect(role("row", { name: /^Preview/u })).toExist();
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
});

layer(browserAt("/projects/kiosk/settings", { isSignedIn: true }), {
  buildPerTest: true,
})("the news about a refused name of an environment", (it) => {
  it.effect("takes the news away also if the list does not load", () =>
    Effect.gen(function* () {
      const app = yield* openAgain("Production");
      const mood = yield* ServerMood;

      yield* lateAnswer;

      yield* app.expect(unchanged).toExist();

      yield* app.type(label("Name"), "Preview");

      yield* Ref.set(mood, "placeless");

      yield* app.click(save);

      yield* app.expect(role("dialog")).toBeAbsent();

      yield* app.expect(unchanged).toBeAbsent();
    })
  );

  it.effect("takes the news away as soon as somebody else saves a name", () =>
    Effect.gen(function* () {
      const app = yield* openAgain("Production");

      yield* lateAnswer;

      yield* returnLater;

      yield* app.expect(unchanged).toExist();

      yield* renameTo("Preview");

      yield* returnLater;

      yield* app.expect(role("row", { name: /^Preview/u })).toExist();

      yield* app.expect(Locator.text(/ is unchanged\./u)).toBeAbsent();
    })
  );

  it.effect("says that a name was refused, also if the list was old", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* renameTo("Preview");

      yield* chooseAction(app, "Staging", "Rename");

      yield* app.type(label("Name"), "Production");

      yield* closeEarly(app, save);

      yield* lateAnswer;

      yield* app.expect(role("row", { name: /^Preview/u })).toExist();

      yield* app.expect(Locator.text(/^“Preview” is unchanged\./u)).toExist();
    })
  );

  it.effect("does not say why another environment kept its name", () =>
    Effect.gen(function* () {
      const app = yield* renameNext({ first: "Production", next: "Canary" });

      yield* app.expect(unchanged).toExist();

      yield* lateAnswer;

      yield* app.expect(role("row", { name: /^Canary/u })).toExist();

      yield* app.expect(unchanged).toExist();
    })
  );
});
