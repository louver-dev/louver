import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, returnLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, staging } from "#test/setup/kiosk.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const rename = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  from: string,
  to: string
) {
  yield* chooseAction(app, from, "Rename");

  yield* app.type(label("Name"), to);

  yield* app.click(button("Save name"));
});

const create = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button("New environment"));

  yield* app.type(label("Name"), "Preview");

  yield* app.click(button("Create environment"));
});

const openWithoutList = Effect.tap(openApp, () =>
  Effect.flatMap(ServerMood, (mood) => Ref.set(mood, "placeless"))
);

const row = (name: RegExp) => role("row", { name });

layer(browserAt("/projects/kiosk/settings", { isSignedIn: true }), {
  buildPerTest: true,
})("environments before their list loads again", (it) => {
  it.effect(
    "show a new name in the list, in the question, and after a deletion",
    () =>
      Effect.gen(function* () {
        const app = yield* openWithoutList;

        yield* rename(app, "Staging", "Preview");

        yield* rename(app, "Production", "Live");

        yield* app.expect(row(/^Live/u)).toExist();

        yield* chooseAction(app, "Preview", "Delete");

        yield* app.type(label("Enter staging to delete it"), "staging");

        yield* app.click(
          Locator.inside(role("dialog"), button("Delete environment"))
        );

        yield* app.expect(Locator.text("“Preview” is deleted.")).toExist();
      })
  );

  it.effect.each([
    {
      change: (app: Effect.Success<typeof openApp>) =>
        rename(app, "Staging", "Preview"),
      name: "a new name",
      shown: row(/^Preview/u),
    },
    {
      change: create,
      name: "what to do next",
      shown: Locator.text(/^“Preview” is ready\./u),
    },
  ])("keep $name while another environment changes", ({ change, shown }) =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* returnLater;

      yield* Ref.set(mood, "late");

      yield* Effect.addFinalizer(() => lateAnswer);

      yield* change(app);

      yield* lateAnswer;

      yield* app.click(
        role("switch").pipe(Locator.inside(row(/^Production/u)))
      );

      yield* app.expect(shown).toExist();
    })
  );

  it.effect("show after Back the name that somebody else saved", () =>
    Effect.gen(function* () {
      const app = yield* openWithoutList;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* rename(app, "Staging", "Preview");

      yield* app.expect(row(/^Preview/u)).toExist();

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 second");

      yield* asSomebodyElse((louver) =>
        louver["environments.rename"]({
          environmentId: staging.id,
          name: NameSchema.make("Canary"),
          projectId: kiosk.id,
        })
      );

      yield* leaveFor("/projects/kiosk/flags");

      yield* router.back;

      yield* app.expect(row(/^Canary/u)).toExist();
    })
  );
});
