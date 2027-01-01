import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { changeElsewhere, leaveFor, returnLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import {
  openProjects,
  projectField,
  projectIn,
  projectQuestions,
  withArcades,
} from "#test/setup/pages/project-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const arcadeFlags = "/projects/arcade-1/flags";
const kioskFlags = "/projects/kiosk/flags";
const flag = HtmlLocator.role("link", { name: "New checkout" });
const lostPage = heading("This page cannot load");
const missingPage = heading("This page does not exist");
const role = { projectId: kiosk.id, userId: jonas.id };

const loseRole = asSomebodyElse((louver) => louver["members.remove"](role));

const getRole = asSomebodyElse((louver) =>
  louver["members.set"]({ ...role, role: "editor" })
);

const feel = (mood: Mood) =>
  Effect.flatMap(ServerMood, (server) => Ref.set(server, mood));

const goBack = Router.Router.pipe(
  Effect.flatMap((router) => router.back),
  Effect.andThen(TestHost.settle)
);

const mostCalls = 150;

const limited = HttpClient.HttpClient.pipe(
  Effect.map(
    HttpClient.transform((response) =>
      ServerCalls.pipe(
        Effect.flatMap(Ref.get),
        Effect.flatMap((calls) =>
          calls.length < mostCalls ? response : Effect.never
        )
      )
    )
  ),
  Layer.effect(HttpClient.HttpClient)
);

const openKiosk = Effect.gen(function* () {
  const app = yield* openApp;

  yield* leaveFor(kioskFlags);

  yield* app.expect(flag).toExist();

  return app;
});

const many = { ...withNewCheckout, ...withArcades(12) };
const eleven = { ...withNewCheckout, ...withArcades(10) };

layer(limited.pipe(Layer.provideMerge(browserAt(arcadeFlags, eleven))), {
  buildPerTest: true,
})("the last one of eleven projects, after the person lost the role", (it) => {
  for (const mood of ["hesitant", "keyless"] as const) {
    it.effect(`stays closed while the server is ${mood}`, () =>
      Effect.gen(function* () {
        const app = yield* openKiosk;
        const before = yield* projectQuestions;

        yield* feel(mood);

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(flag).toBeAbsent();

        const after = yield* projectQuestions;

        expect(after.length - before.length).toBeLessThan(10);

        yield* feel("well");

        yield* TestClock.adjust("10 seconds");

        yield* leaveFor(arcadeFlags);

        yield* leaveFor(kioskFlags);

        yield* app.expect(missingPage).toExist();
      })
    );
  }
});

layer(browserAt(arcadeFlags, many), { buildPerTest: true })(
  "a project beyond the first ten, after the person lost the role",
  (it) => {
    it.effect("shows nothing old when they pick it from an old list", () =>
      Effect.gen(function* () {
        const app = yield* openKiosk;

        yield* leaveFor(arcadeFlags);

        yield* openProjects(app);

        yield* loseRole;

        yield* TestClock.adjust("2 minutes");

        yield* leaveFor(kioskFlags);

        yield* app.expect(missingPage).toExist();

        yield* leaveFor(arcadeFlags);

        yield* feel("late");

        yield* openProjects(app);

        yield* app.click(projectIn(/^Kiosk /u));

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(missingPage).toExist();
      })
    );

    it.effect("shows nothing old on the way back from another page", () =>
      Effect.gen(function* () {
        const app = yield* openKiosk;

        yield* feel("hesitant");

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(flag).toBeAbsent();

        yield* leaveFor("/nowhere");

        yield* feel("late");

        yield* goBack;

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(missingPage).toExist();
      })
    );

    it.effect("opens when they have it again and open another page of it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* leaveFor("/projects/kiosk/segments");

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(missingPage).toExist();

        yield* getRole;

        yield* TestClock.adjust("1 second");

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("is asked for at each page of it, however fast the answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* leaveFor("/projects/kiosk/segments");

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(missingPage).toExist();

        yield* leaveFor("/projects/kiosk/settings");

        yield* getRole;

        yield* TestClock.adjust("1 second");

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("opens with their next page of it when an answer got lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* leaveFor("/projects/kiosk/segments");

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(missingPage).toExist();

        yield* getRole;

        yield* feel("keyless");

        yield* leaveFor("/projects/kiosk/settings");

        yield* app.expect(lostPage).toExist();

        yield* feel("well");

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("opens with Try again after two refusals and a detour", () =>
      Effect.gen(function* () {
        const app = yield* openKiosk;

        yield* feel("barred");

        yield* returnLater;

        yield* app.expect(lostPage).toExist();

        yield* feel("well");

        yield* leaveFor(arcadeFlags);

        yield* loseRole;

        yield* TestClock.adjust("2 minutes");

        yield* leaveFor(kioskFlags);

        yield* app.expect(missingPage).toExist();

        yield* leaveFor(arcadeFlags);

        yield* getRole;

        yield* leaveFor(kioskFlags);

        yield* app.expect(lostPage).toExist();

        yield* app.click(button("Try again"));

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("opens when they have it again and come from the profile", () =>
      Effect.gen(function* () {
        const app = yield* openKiosk;

        yield* changeElsewhere((louver) => louver["members.remove"](role));

        yield* app.expect(missingPage).toExist();

        yield* leaveFor("/profile");

        yield* app.expect(projectField).toHaveText("Arcade 1");

        yield* getRole;

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );
  }
);

layer(browserAt(arcadeFlags, many), { buildPerTest: true })(
  "a project beyond the first ten whose first answer got lost",
  (it) => {
    it.effect("is asked for again when the person returns to it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* feel("keyless");

        yield* leaveFor(kioskFlags);

        yield* app.expect(lostPage).toExist();

        yield* leaveFor("/profile");

        yield* app.expect(projectField).toHaveText("Arcade 1");

        yield* feel("well");

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("waits for a new answer on the way back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* feel("keyless");

        yield* leaveFor(kioskFlags);

        yield* app.expect(lostPage).toExist();

        yield* leaveFor("/nowhere");

        yield* feel("hesitant");

        yield* goBack;

        yield* app.expect(lostPage).toBeAbsent();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("says so on the start page, and opens after another try", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* feel("keyless");

        yield* leaveFor(kioskFlags);

        yield* leaveFor("/");

        yield* app.expect(lostPage).toExist();

        yield* feel("well");

        yield* app.click(button("Try again"));

        yield* app.expect(flag).toExist();
      })
    );
  }
);

const sections = HtmlLocator.role("navigation", { name: "Sections" });

layer(browserAt(kioskFlags, many), { buildPerTest: true })(
  "a project beyond the first ten that the server refuses",
  (it) => {
    it.effect("does not exist when the answer says so too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(flag).toExist();

        yield* feel("barred");

        yield* loseRole;

        yield* TestClock.adjust("1 minute");

        yield* app.expect(missingPage).toExist();

        yield* app
          .expect(Locator.inside(sections, Locator.text("Kiosk")))
          .toBeAbsent();

        yield* feel("well");

        yield* getRole;

        yield* leaveFor(arcadeFlags);

        yield* leaveFor(kioskFlags);

        yield* app.expect(flag).toExist();
      })
    );
  }
);
