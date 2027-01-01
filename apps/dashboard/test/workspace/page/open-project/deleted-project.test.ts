import { expect, layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { changeElsewhere, leaveFor } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { bakery, jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { projectField, withArcades } from "#test/setup/pages/project-list.ts";

const { label, role } = HtmlLocator;

const settings = "/projects/kiosk/settings?view=project";
const confirm = Locator.inside(role("dialog"), button("Delete project"));

const nameInMenu = Locator.inside(
  role("navigation", { name: "Sections" }),
  Locator.text("Kiosk")
);

const address = Effect.map(Router.Router, (router) => router.location().url);

const deleteWhile = Effect.fnUntraced(function* (mood: Mood) {
  const app = yield* openApp;
  const server = yield* ServerMood;

  yield* app.click(button("Delete project"));

  yield* app.type(label("Enter kiosk to delete it"), "kiosk");

  yield* TestClock.adjust("1 minute");

  yield* Ref.set(server, mood);

  yield* app.click(confirm);

  return app;
});

const ownerOf = (arcades: number) => ({
  isSignedIn: true,
  projects: withArcades(arcades).projects,
});

layer(browserAt(settings, ownerOf(10)), { buildPerTest: true })(
  "a project beyond the first ten that the person deletes",
  (it) => {
    it.effect("gives way to the first project at once", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("hesitant");

        yield* app.expect(button("Project Arcade 1")).toExist();

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("leaves nothing of its name when the page is another one", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("late");

        yield* TestClock.adjust("5 seconds");

        yield* leaveFor("/profile");

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(button("Project Arcade 1")).toExist();

        yield* leaveFor("/projects/kiosk/flags");

        yield* app.expect(nameInMenu).toBeAbsent();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(heading("This page does not exist")).toExist();
      })
    );

    it.effect("leaves another page alone that does not exist either", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("behind");

        yield* leaveFor("/projects/unknown/flags");

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(heading("This page does not exist")).toExist();
      })
    );

    it.effect("gives way too when the tab knew it before the answer", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("behind");

        yield* comeBack;

        yield* app.expect(heading("This page does not exist")).toExist();

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(heading("Flags")).toExist();
      })
    );
  }
);

layer(browserAt(settings, ownerOf(11)), { buildPerTest: true })(
  "a project that goes while another one loads",
  (it) => {
    it.effect("does not take the person away from that one", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("late");

        yield* TestClock.adjust("5 seconds");

        yield* leaveFor("/projects/arcade-11/flags");

        yield* TestClock.adjust("30 seconds");

        yield* app.expect(projectField).toHaveText("Arcade 11");

        const opened = yield* address;

        expect(opened).toBe("/projects/arcade-11/flags");
      })
    );
  }
);

const withBakery = {
  isSignedIn: true,
  projects: [bakery, kiosk],
};

layer(browserAt(settings, withBakery), { buildPerTest: true })(
  "one of two projects that the person deletes",
  (it) => {
    it.effect("gives way to the other one", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("well");

        yield* app.expect(button("Project Bakery")).toExist();

        yield* app.expect(heading("Flags")).toExist();

        const opened = yield* address;

        expect(opened).toBe("/projects/bakery/flags");
      })
    );

    it.effect("is not the last one any more when the page is another one", () =>
      Effect.gen(function* () {
        const app = yield* deleteWhile("late");

        yield* TestClock.adjust("5 seconds");

        yield* leaveFor("/profile");

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(button("Project Bakery")).toExist();

        yield* TestClock.adjust("20 seconds");

        const opened = yield* address;

        expect(opened).toBe("/profile");
      })
    );
  }
);

const members = Arr.map([bakery, kiosk], ({ id }) =>
  MemberSchema.make({ projectId: id, role: "admin", userId: jonas.id })
);

layer(
  browserAt("/projects/kiosk/settings?view=members", {
    ...withBakery,
    members,
    user: jonas,
  })
)("one of two projects that the person leaves", (it) => {
  it.effect("gives way to the other one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Remove: Jonas Öztürk"));

      yield* app.click(button("Leave project"));

      yield* app.expect(heading("Flags")).toExist();

      const opened = yield* address;

      expect(opened).toBe("/projects/bakery/flags");
    })
  );
});

layer(
  browserAt("/projects/kiosk/settings?view=members", {
    isSignedIn: true,
    members: Arr.filter(members, ({ projectId }) => projectId === kiosk.id),
    projects: [kiosk],
    user: jonas,
  })
)("the only project, which the person leaves and gets back", (it) => {
  it.effect("opens from the start page again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Remove: Jonas Öztürk"));

      yield* app.click(button("Leave project"));

      yield* app.expect(heading("No project yet")).toExist();

      yield* leaveFor("/profile");

      yield* changeElsewhere((louver) =>
        louver["members.set"]({
          projectId: kiosk.id,
          role: "editor",
          userId: jonas.id,
        })
      );

      yield* leaveFor("/");

      const opened = yield* address;

      expect(opened).toBe("/projects/kiosk/flags");
    })
  );
});
