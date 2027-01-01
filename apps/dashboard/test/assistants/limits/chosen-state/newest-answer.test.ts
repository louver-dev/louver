import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import {
  allProjects,
  atStart,
  change,
  count,
  hiddenNote,
  inDialog,
  named,
  openChoice,
  save,
  search,
  tooEarly,
} from "#test/assistants/limits-choice.ts";
import { changeElsewhere } from "#test/setup/away.ts";
import { comeBack, openApp } from "#test/setup/browser.ts";
import { arcadeOf, jonas, kiosk } from "#test/setup/kiosk.ts";
import { releaseToken } from "#test/setup/louver/access.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label } = HtmlLocator;

const arcade = arcadeOf(7);
const loseArcade = { projectId: arcade.id, userId: jonas.id };

type App = Effect.Success<typeof openApp>;

const openLimits = (app: App) =>
  app.click(button(/^Change what Release script/u));

const expectWait = Effect.fnUntraced(function* <E, R>(
  app: App,
  open: Effect.Effect<unknown, E, R>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "lagging");

  yield* open;

  yield* app.expect(count("2 projects chosen")).toExist();

  yield* app.click(save);

  yield* app.expect(tooEarly).toExist();

  yield* TestClock.adjust("10 seconds");

  yield* app.expect(tooEarly).toBeAbsent();

  yield* app.expect(hiddenNote).toExist();

  yield* app.click(save);

  yield* app.expect(save).toBeAbsent();
});

layer(atStart(12, { chosen: [kiosk, arcade], hidden: [arcade] }), {
  buildPerTest: true,
})("the form for limits while the server takes long", (it) => {
  it.effect("is not sent before the first answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* expectWait(app, openLimits(app));
    })
  );
});

const closed = {
  back: openLimits,
  leave: (app: App) => app.click(inDialog(button("Cancel"))),
};

const pauses = [
  { ...closed, name: "30 seconds after the form closes", time: "30 seconds" },
  { ...closed, name: "10 minutes after the form closes", time: "10 minutes" },
  {
    back: (app: App) => app.change(allProjects, { checked: false }),
    leave: (app: App) => app.change(allProjects, { checked: true }),
    name: "10 minutes after a tick at all projects",
    time: "10 minutes",
  },
  {
    back: (app: App) => app.change(named("Arcade 2"), { checked: false }),
    leave: (app: App) => app.change(named("Arcade 2"), { checked: true }),
    name: "right after another project",
    time: "1 second",
  },
] as const;

layer(atStart(12, { chosen: [kiosk, arcade] }), { buildPerTest: true })(
  "a choice that comes back after somebody took one of its projects away",
  (it) => {
    it.effect.each(pauses)(
      "is asked about again $name",
      ({ back, leave, time }) =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* openLimits(app);

          yield* app.expect(named("Arcade 7")).toBeChecked();

          yield* leave(app);

          yield* asSomebodyElse((louver) =>
            louver["members.remove"](loseArcade)
          );

          yield* TestClock.adjust(time);

          yield* expectWait(app, back(app));
        })
    );
  }
);

layer(atStart(12), { buildPerTest: true })(
  "the form for limits while answers are on their way",
  (it) => {
    it.effect("does not use an answer about other limits", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;

        yield* app.click(inDialog(button("Cancel")));

        yield* changeElsewhere((louver) =>
          louver["accessTokens.limit"]({
            accessTokenId: releaseToken.id,
            limits: { projects: [kiosk.id, arcade.id], readOnly: true },
          }).pipe(Effect.andThen(louver["members.remove"](loseArcade)))
        );

        yield* expectWait(app, openLimits(app));
      })
    );

    it.effect("says after a tick why it is not sent yet", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "lagging");

        yield* app.change(named("Arcade 7"), { checked: true });

        yield* app.expect(count("2 projects chosen")).toExist();

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);

        yield* app.expect(tooEarly).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(tooEarly).toExist();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(tooEarly).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(change("2 projects")).toExist();
      })
    );

    it.effect("says it until the answer is there, and not again", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "lagging");

        yield* app.change(named("Arcade 7"), { checked: true });

        yield* app.click(save);

        yield* app.change(
          inDialog(label("Read and change", { exact: false })),
          {
            checked: true,
          }
        );

        yield* app.expect(tooEarly).toExist();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(tooEarly).toBeAbsent();

        yield* comeBack;

        yield* app.expect(save).toExist();

        yield* app.expect(tooEarly).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(tooEarly).toExist();
      })
    );
  }
);

layer(atStart(12, { chosen: [kiosk, arcade] }), { buildPerTest: true })(
  "a search that got lost in the form for limits",
  (it) => {
    it.effect("asks about the chosen projects too, when it tries again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* openLimits(app);

        yield* app.expect(named("Arcade 7")).toBeChecked();

        yield* Ref.set(mood, "listless");

        yield* app.type(search, "Arcade 7");

        yield* asSomebodyElse((louver) => louver["members.remove"](loseArcade));

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(named("Arcade 7")).toBeAbsent();

        yield* app.expect(hiddenNote).toExist();
      })
    );
  }
);
