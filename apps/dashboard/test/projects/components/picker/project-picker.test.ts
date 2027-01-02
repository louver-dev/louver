import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { heading } from "#test/setup/pages/by-name.ts";
import {
  openProjects,
  projectField,
  projectIn,
  projectQuestions,
  projectSearch,
  withArcades,
} from "#test/setup/pages/project-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const address = Effect.map(Router.Router, (router) => router.location().url);
const flag = HtmlLocator.role("link", { name: "New checkout" });

const firstRow = Locator.make("the first project", (root) =>
  Arr.take(Locator.all(root, projectIn()), 1)
);

const withMany = { ...withNewCheckout, ...withArcades(59) };

layer(browserAt("/projects/arcade-2/segments", withMany), {
  buildPerTest: true,
})("the list of 60 projects", (it) => {
  it.effect("shows the first ones at once, and then more", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const closed = yield* projectQuestions;

      yield* Ref.set(mood, "late");

      yield* openProjects(app);

      yield* app.expect(projectIn()).toHaveCount(10);

      yield* app.expect(Locator.text("60 projects")).toExist();

      yield* app
        .expect(projectIn(/^Arcade 2 /u))
        .toHaveAttribute("aria-selected", "true");

      yield* app.mounted(HtmlMount.OnScreen, true);

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(projectIn()).toHaveCount(50);

      const opened = yield* projectQuestions;

      yield* app.mounted(HtmlMount.OnScreen, true);

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(projectIn()).toHaveCount(60);

      expect([closed, opened]).toStrictEqual([
        ["projects.page"],
        ["projects.page", "projects.page"],
      ]);
    })
  );

  it.effect("finds a project by its key, and opens the same area of it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* openProjects(app);

      yield* app.type(projectSearch, "nowhere");

      yield* app
        .expect(Locator.text("“nowhere” is not in a name or key."))
        .toExist();

      yield* Ref.set(mood, "late");

      yield* app.type(projectSearch, "arcade-37");

      yield* app.keydown(projectSearch, "Enter");

      yield* app.expect(projectField).toHaveText("Arcade 2");

      yield* TestClock.adjust("20 seconds");

      yield* app.expect(projectField).toHaveText("Arcade 37");

      yield* app.expect(projectIn()).toBeAbsent();

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-37/segments");
    })
  );

  it.effect("keeps its rows until the answer to a search arrives", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* openProjects(app);

      yield* leaveFor("/projects/arcade-2/flags");

      yield* openProjects(app);

      yield* app.expect(projectIn()).toHaveCount(50);

      yield* Ref.set(mood, "late");

      yield* app.type(projectSearch, "arcade-37");

      yield* app.expect(projectIn()).toHaveCount(50);
    })
  );

  it.effect("closes when the page changes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* openProjects(app);

      yield* app.type(projectSearch, "arcade-37");

      yield* leaveFor("/projects/arcade-2/flags");

      yield* app.expect(projectField).toHaveAttribute("aria-expanded", "false");

      yield* openProjects(app);

      yield* app.expect(projectIn()).toHaveCount(50);
    })
  );
});

layer(browserAt("/projects/arcade-1/flags", withMany), { buildPerTest: true })(
  "a picked project beyond the first ten",
  (it) => {
    it.effect("opens at once if the tab has just shown it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* leaveFor("/projects/kiosk/flags");

        yield* app.expect(flag).toExist();

        yield* leaveFor("/projects/arcade-1/flags");

        yield* openProjects(app);

        yield* app.type(projectSearch, "kiosk");

        yield* app.expect(projectIn()).toHaveCount(1);

        yield* Ref.set(mood, "late");

        yield* app.keydown(projectSearch, "Enter");

        yield* app.expect(projectField).toHaveText("Kiosk");

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("stands above the others when the list opens again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* leaveFor("/projects/kiosk/flags");

        yield* openProjects(app);

        yield* app.expect(projectIn()).toHaveCount(51);

        yield* app.expect(firstRow).toHaveText("Kiosk kiosk");

        yield* app
          .expect(projectIn(/^Kiosk/u))
          .toHaveAttribute("aria-selected", "true");
      })
    );

    it.effect("does not exist if somebody deleted it in the meantime", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* openProjects(app);

        yield* app.type(projectSearch, "arcade 50");

        yield* app.expect(projectIn()).toHaveCount(1);

        yield* asSomebodyElse((louver) =>
          louver["projects.delete"]({ projectId: arcadeOf(50).id })
        );

        yield* app.keydown(projectSearch, "Enter");

        yield* app.expect(heading("This page does not exist")).toExist();
      })
    );
  }
);

const pickLast = Effect.gen(function* () {
  const app = yield* openApp;
  const mood = yield* ServerMood;

  yield* openProjects(app);

  yield* Ref.set(mood, "hesitant");

  yield* app.type(projectSearch, "a");

  yield* app.click(projectIn(/^Arcade 50 /u));

  return app;
});

layer(browserAt("/projects/arcade-1/segments", withMany), {
  buildPerTest: true,
})("a picked project that the server has to look for", (it) => {
  it.effect("opens after a second, and its page waits for the answer", () =>
    Effect.gen(function* () {
      const app = yield* pickLast;

      yield* TestClock.adjust("900 millis");

      yield* app.expect(heading("Segments")).toExist();

      yield* app.expect(projectField).toHaveAttribute("aria-expanded", "true");

      yield* app
        .expect(projectIn(/^Arcade 50 /u))
        .toHaveAttribute("aria-busy", "true");

      yield* app.expect(Locator.text("“Arcade 50” opens…")).toExist();

      yield* TestClock.adjust("100 millis");

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-50/segments");

      yield* app.expect(heading("Segments")).toBeAbsent();

      yield* TestClock.adjust("9 seconds");

      yield* app.expect(projectField).toHaveText("Arcade 50");

      const calls = yield* projectQuestions;

      expect(calls).toStrictEqual([
        "projects.page",
        "projects.page",
        "projects.page",
        "projects.byKey",
      ]);
    })
  );

  it.effect("stays closed when the person closes the list", () =>
    Effect.gen(function* () {
      const app = yield* pickLast;

      yield* app.keydown(projectSearch, "Escape");

      yield* TestClock.adjust("20 seconds");

      yield* app.expect(projectIn()).toBeAbsent();

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-1/segments");
    })
  );

  it.effect("gives way to Back on the same page", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;

      yield* leaveFor("/projects/arcade-1/segments#content");

      const app = yield* pickLast;

      yield* router.back;

      yield* app.expect(projectField).toHaveAttribute("aria-expanded", "false");

      yield* TestClock.adjust("20 seconds");

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-1/segments");
    })
  );

  it.effect("gives way to another page that the person opens", () =>
    Effect.gen(function* () {
      yield* pickLast;

      yield* leaveFor("/projects/arcade-1/flags");

      yield* TestClock.adjust("20 seconds");

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-1/flags");
    })
  );

  it.effect("gives way to a new search", () =>
    Effect.gen(function* () {
      const app = yield* pickLast;

      yield* app.type(projectSearch, "arcade 3");

      yield* TestClock.adjust("20 seconds");

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-1/segments");
    })
  );

  it.effect("gives way to Enter for a search that has no answer yet", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* openProjects(app);

      yield* app.expect(projectIn()).toHaveCount(50);

      yield* Ref.set(mood, "late");

      yield* app.type(projectSearch, "arcade 37");

      yield* app.click(projectIn(/^Arcade 40 /u));

      yield* app.keydown(projectSearch, "Enter");

      yield* TestClock.adjust("5 seconds");

      const waiting = yield* address;

      yield* TestClock.adjust("20 seconds");

      const opened = yield* address;

      expect([waiting, opened]).toStrictEqual([
        "/projects/arcade-1/segments",
        "/projects/arcade-37/segments",
      ]);
    })
  );

  it.effect("gives way to the next choice", () =>
    Effect.gen(function* () {
      const app = yield* pickLast;

      yield* TestClock.adjust("500 millis");

      yield* app.click(projectIn(/^Arcade 50 /u));

      yield* app.click(projectIn(/^Arcade 3 /u));

      const opened = yield* address;

      expect(opened).toBe("/projects/arcade-3/segments");

      yield* TestClock.adjust("20 seconds");

      yield* app.expect(projectField).toHaveText("Arcade 3");
    })
  );
});
