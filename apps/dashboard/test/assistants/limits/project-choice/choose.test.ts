import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import {
  allProjects,
  atStart,
  change,
  count,
  inDialog,
  named,
  openChoice,
  project,
  save,
  savedLimits,
  search,
} from "#test/assistants/limits-choice.ts";
import { returnLater } from "#test/setup/away.ts";
import { alert, browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import {
  projectQuestions,
  withArcades,
} from "#test/setup/pages/project-list.ts";
import { english } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const firstRow = Locator.make("the first project", (root) =>
  Arr.take(inDialog(role("listitem")).all(root), 1)
);

layer(atStart(59), { buildPerTest: true })(
  "the choice among 60 projects",
  (it) => {
    it.effect("starts with the chosen ones, and no row moves after that", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;

        yield* app.expect(firstRow).toHaveText("Kiosk kiosk");

        yield* app.expect(named("Kiosk")).toBeChecked();

        yield* app.change(named("Arcade 7"), { checked: true });

        yield* app.change(named("Kiosk"), { checked: false });

        yield* app.expect(firstRow).toHaveText("Kiosk kiosk");

        yield* app.click(inDialog(button("Cancel")));

        yield* app.click(change("Kiosk"));

        yield* app.expect(named("Arcade 7")).toBeChecked(false);

        yield* app.expect(named("Kiosk")).toBeChecked();
      })
    );

    it.effect("keeps what is chosen through a search and more rows", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;

        yield* app.type(search, "arcade-37");

        yield* app.expect(project).toHaveCount(1);

        yield* app.change(named("Arcade 37"), { checked: true });

        yield* app.type(search, "");

        yield* app.expect(project).toHaveCount(50);

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(project).toHaveCount(60);

        yield* app.expect(named("Arcade 37")).toBeChecked();
      })
    );

    it.effect("saves a project that the loaded rows do not have", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;

        yield* app.type(search, "arcade-59");

        yield* app.change(named("Arcade 59"), { checked: true });

        yield* app.type(search, "");

        yield* app.expect(project).toHaveCount(50);

        yield* app.expect(named("Arcade 59")).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(save).toBeAbsent();

        const limits = yield* savedLimits;

        expect(limits).toStrictEqual([
          { projects: [kiosk.id, arcadeOf(59).id], readOnly: true },
        ]);
      })
    );

    it.effect("keeps its rows until the next answer arrives", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;
        const mood = yield* ServerMood;

        yield* app.expect(project).toHaveCount(50);

        yield* Ref.set(mood, "late");

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(project).toHaveCount(50);

        yield* app.type(search, "arcade-37");

        yield* app.expect(project).toHaveCount(50);

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(project).toHaveCount(1);
      })
    );

    it.effect("says that a search failed, and keeps what is chosen", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        yield* app.type(search, "arcade-37");

        yield* app.expect(project).toBeAbsent();

        yield* app.expect(count("One project chosen")).toExist();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(named("Arcade 37")).toBeChecked(false);
      })
    );
  }
);

layer(atStart(12), { buildPerTest: true })(
  "the form for limits of a person with 13 projects",
  (it) => {
    it.effect(
      "asks one question for the list and one for the chosen projects when it opens",
      () =>
        Effect.gen(function* () {
          const app = yield* openChoice;

          yield* app.expect(named("Kiosk")).toBeChecked();

          const calls = yield* projectQuestions;

          expect(calls).toStrictEqual([
            "projects.page",
            "projects.page",
            "projects.page",
          ]);
        })
    );
  }
);

layer(atStart(12), { buildPerTest: true })(
  "the choice while the server has problems",
  (it) => {
    it.effect("keeps what is chosen, and waits until it loads", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        yield* app.click(change("Kiosk"));

        yield* app
          .expect(inDialog(alert))
          .toHaveText("Your projects did not load.");

        yield* app
          .expect(inDialog(Locator.text(english.text("unavailable.server"))))
          .toBeAbsent();

        yield* app.expect(project).toBeAbsent();

        yield* app.expect(save).toHaveAttribute("aria-disabled", "true");

        yield* Ref.set(mood, "well");

        yield* app.click(inDialog(button("Try again")));

        yield* app.expect(named("Kiosk")).toBeChecked();

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);
      })
    );

    it.effect("asks again by itself after a tick without an answer", () =>
      Effect.gen(function* () {
        const app = yield* openChoice;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "listless");

        yield* app.change(named("Arcade 7"), { checked: true });

        yield* app.expect(inDialog(alert)).toExist();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(inDialog(alert)).toBeAbsent();

        yield* app.click(save);

        yield* app.expect(change("2 projects")).toExist();
      })
    );
  }
);

const sizes = [
  { arcades: 9, asked: ["projects.page"] },
  { arcades: 12, asked: ["projects.page", "projects.page"] },
];

for (const { arcades, asked } of sizes) {
  layer(browserAt("/assistants", withArcades(arcades)), { buildPerTest: true })(
    `a new token of a person with ${arcades + 1} projects`,
    (it) => {
      it.effect("can use each of them, also while the server is gone", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(button("Create token"));

          yield* app.change(allProjects, { checked: false });

          yield* app.expect(project).toHaveCount(arcades + 1);

          const calls = yield* projectQuestions;

          expect(calls).toStrictEqual(asked);

          yield* Ref.set(mood, "gone");

          yield* returnLater;

          yield* app.expect(project).toHaveCount(arcades + 1);
        })
      );
    }
  );
}
