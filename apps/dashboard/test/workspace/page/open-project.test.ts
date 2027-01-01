import { expect, layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import {
  changeElsewhere,
  leaveFor,
  loseAccess,
  retryWhenWell,
} from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf, bakery, jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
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
const missingPage = heading("This page does not exist");

const role = { projectId: kiosk.id, userId: jonas.id };

const loseRole = changeElsewhere((louver) => louver["members.remove"](role));

const sizes = [
  {
    arcades: 9,
    asked: ["projects.page"],
    first: button("Project Arcade 1"),
    menu: button("Project Kiosk"),
    name: "among the first ten",
  },
  {
    arcades: 12,
    asked: ["projects.page", "projects.byKey"],
    first: projectField,
    menu: projectField,
    name: "beyond the first ten",
  },
];

for (const { arcades, asked, first, menu, name } of sizes) {
  const start = { ...withNewCheckout, ...withArcades(arcades) };

  layer(browserAt(kioskFlags, start), { buildPerTest: true })(
    `the address of a project ${name}`,
    (it) => {
      it.effect("opens it with as few questions as possible", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(flag).toExist();

          yield* app.expect(menu).toHaveText("Kiosk");

          const calls = yield* projectQuestions;

          expect(calls).toStrictEqual(asked);
        })
      );

      it.effect("is still the project of a page without one", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* leaveFor("/profile");

          yield* app.expect(menu).toHaveText("Kiosk");

          const calls = yield* projectQuestions;

          expect(calls).toStrictEqual(asked);
        })
      );

      it.effect("shows nothing of it while the server refuses it", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(flag).toExist();

          yield* loseAccess;

          yield* app.expect(flag).toBeAbsent();

          yield* retryWhenWell(app);

          yield* TestClock.adjust("1 second");

          yield* app.expect(flag).toExist();
        })
      );

      it.effect("does not exist any more after the person lost the role", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(flag).toExist();

          yield* loseRole;

          yield* app.expect(flag).toBeAbsent();

          yield* app.expect(missingPage).toExist();
        })
      );

      it.effect("stays out of sight on the way back after that", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* loseRole;

          yield* leaveFor(arcadeFlags);

          yield* Ref.set(mood, "late");

          yield* leaveFor(kioskFlags);

          yield* app.expect(menu).toBeAbsent();

          yield* TestClock.adjust("10 seconds");

          yield* app.expect(missingPage).toExist();
        })
      );

      it.effect("gives way to the first one on a page without a project", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* leaveFor("/profile");

          yield* loseRole;

          yield* app.expect(first).toHaveText("Arcade 1");
        })
      );

      it.effect("has the name that somebody else gave it", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* changeElsewhere((louver) =>
            louver["projects.rename"]({
              name: NameSchema.make("Night kiosk"),
              projectId: kiosk.id,
            })
          );

          yield* app
            .expect(HtmlLocator.role("navigation", { name: "Sections" }))
            .toHaveText(/Night kiosk/u);
        })
      );
    }
  );
}

const beyond = arcadeOf(12);

layer(
  browserAt(arcadeFlags, {
    ...withNewCheckout,
    ...withArcades(12),
  }),
  {
    buildPerTest: true,
  }
)("the way to a project beyond the first ten", (it) => {
  it.effect("waits for the answer without another project or an error", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "late");

      yield* leaveFor(kioskFlags);

      yield* app.expect(projectField).toBeAbsent();

      yield* app.expect(missingPage).toBeAbsent();

      yield* TestClock.adjust("1 minute");

      yield* app.expect(flag).toExist();
    })
  );

  it.effect("leads there from the start page before the answer too", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "late");

      yield* leaveFor(kioskFlags);

      yield* leaveFor("/");

      yield* app.expect(projectField).toBeAbsent();

      yield* app.expect(heading("No project yet")).toBeAbsent();

      yield* TestClock.adjust("1 minute");

      yield* app.expect(projectField).toHaveText("Kiosk");

      yield* app.expect(flag).toExist();
    })
  );

  it.effect("does not show the last one of them meanwhile", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* leaveFor(`/projects/${beyond.key}/flags`);

      yield* app.expect(projectField).toHaveText(beyond.name);

      yield* Ref.set(mood, "late");

      yield* leaveFor(kioskFlags);

      yield* app.expect(projectField).toBeAbsent();
    })
  );

  it.effect("shows it at once on the way back to it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* leaveFor(kioskFlags);

      yield* leaveFor(arcadeFlags);

      yield* Ref.set(mood, "late");

      yield* leaveFor(kioskFlags);

      yield* app.expect(flag).toExist();
    })
  );
});

const getRole = asSomebodyElse((louver) =>
  louver["members.set"]({ ...role, role: "editor" })
);

layer(browserAt(kioskFlags, { ...withNewCheckout, ...withArcades(12) }), {
  buildPerTest: true,
})("a person who lost the role in a project beyond the first ten", (it) => {
  it.effect("opens its address as soon as they have a role again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* loseRole;

      yield* app.expect(missingPage).toExist();

      yield* leaveFor(arcadeFlags);

      yield* getRole;

      yield* leaveFor(kioskFlags);

      yield* app.expect(flag).toExist();
    })
  );

  it.effect("sees it with the next answer when they pick it again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* loseRole;

      yield* leaveFor(arcadeFlags);

      yield* getRole;

      yield* openProjects(app);

      yield* Ref.set(mood, "hesitant");

      yield* app.click(projectIn(/^Kiosk /u));

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(flag).toBeAbsent();

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(flag).toExist();
    })
  );

  it.effect("learns after a pick that the new role is gone too", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* loseRole;

      yield* leaveFor(arcadeFlags);

      yield* getRole;

      yield* openProjects(app);

      yield* asSomebodyElse((louver) => louver["members.remove"](role));

      yield* app.click(projectIn(/^Kiosk /u));

      yield* app.expect(missingPage).toExist();
    })
  );
});

layer(browserAt("/projects/nowhere/flags", withArcades(12)))(
  "the address of a project that does not exist, with many others",
  (it) => {
    it.effect("asks once and says so", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(missingPage).toExist();

        const calls = yield* projectQuestions;

        expect(calls).toStrictEqual(["projects.page", "projects.byKey"]);
      })
    );
  }
);

const oldBakery = {
  ...bakery,
  id: arcadeOf(99).id,
  name: NameSchema.make("Old bakery"),
};

layer(
  browserAt("/projects/bakery/flags", {
    isSignedIn: true,
    projects: [...withArcades(12).projects, oldBakery],
  })
)("a project beyond the first ten that somebody replaced", (it) => {
  it.effect("leads to the new one with its key", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(projectField).toHaveText("Old bakery");

      yield* changeElsewhere((louver) =>
        louver["projects.delete"]({ projectId: oldBakery.id }).pipe(
          Effect.andThen(
            louver["projects.create"]({ key: bakery.key, name: bakery.name })
          )
        )
      );

      yield* app.expect(projectField).toHaveText("Bakery");
    })
  );
});
