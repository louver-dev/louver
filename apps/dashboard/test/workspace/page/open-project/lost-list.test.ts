import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, returnLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";

const settings = "/projects/kiosk/settings?view=project";
const address = Effect.map(Router.Router, (router) => router.location().url);

const deleteAndLoadList = Effect.fnUntraced(function* (mood: Mood) {
  const app = yield* openApp;
  const server = yield* ServerMood;

  yield* app.click(button("Delete project"));

  yield* app.type(HtmlLocator.label("Enter kiosk to delete it"), "kiosk");

  yield* Ref.set(server, "behind");

  yield* app.click(
    Locator.inside(HtmlLocator.role("dialog"), button("Delete project"))
  );

  yield* TestClock.adjust("5 seconds");

  yield* Ref.set(server, mood);

  yield* TestClock.adjust("6 seconds");

  return app;
});

const starts = [
  {
    after: "/projects/bakery/flags",
    projects: [kiosk, bakery],
    shown: button("Project Bakery"),
  },
  { after: "/", projects: [kiosk], shown: heading("No project yet") },
];

for (const { after, projects, shown } of starts) {
  layer(browserAt(settings, { isSignedIn: true, projects }))(
    `the first of ${projects.length}, deleted before the new list got lost`,
    (it) => {
      it.effect(`leads to ${after}`, () =>
        Effect.gen(function* () {
          const app = yield* deleteAndLoadList("gone");

          yield* TestClock.adjust("20 seconds");

          const opened = yield* address;

          expect(opened).toBe(after);

          yield* app.expect(shown).toExist();
        })
      );
    }
  );
}

layer(browserAt(settings, { isSignedIn: true, projects: [kiosk, bakery] }))(
  "a person who goes on before the new list is there",
  (it) => {
    it.effect("stays where they are", () =>
      Effect.gen(function* () {
        yield* deleteAndLoadList("late");

        yield* leaveFor("/profile");

        yield* TestClock.adjust("20 seconds");

        const opened = yield* address;

        expect(opened).toBe("/profile");
      })
    );
  }
);

layer(browserAt(settings, { isSignedIn: true, projects: [kiosk, bakery] }))(
  "a list that the server read before the deletion",
  (it) => {
    it.effect("does not bring the project back when it arrives after it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* Ref.set(server, "lagging");

        yield* returnLater;

        yield* TestClock.adjust("4 seconds");

        yield* app.click(button("Delete project"));

        yield* app.type(HtmlLocator.label("Enter kiosk to delete it"), "kiosk");

        yield* app.click(
          Locator.inside(HtmlLocator.role("dialog"), button("Delete project"))
        );

        yield* TestClock.adjust("20 seconds");

        const opened = yield* address;

        expect(opened).toBe("/projects/bakery/flags");
      })
    );
  }
);
