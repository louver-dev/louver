import { assert, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { AppRoute } from "#dashboard/routes.ts";
import { changeElsewhere, leaveFor, visitProfile } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { createNightCheckout } from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { projectField, withArcades } from "#test/setup/pages/project-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings?view=project";
const name = role("textbox", { name: "Name" });
const projectKey = label("Enter kiosk to delete it");

const confirm = Locator.inside(role("dialog"), button("Delete project"));

const sections = role("navigation", { name: "Sections" });

const contents = Locator.text(/^It has /u);

const renameProject = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.type(name, "Corner shop");

  yield* app.click(button("Save name"));
});

const deleteProject = Effect.fnUntraced(function* <A, E, R>(
  meanwhile: Effect.Effect<A, E, R>
) {
  const app = yield* openApp;
  const router = yield* Router.Router;

  yield* app.click(button("Delete project"));

  yield* app.type(projectKey, "kiosk");

  yield* meanwhile;

  yield* app.click(confirm);

  yield* app.expect(projectKey).toBeAbsent();

  assert.strictEqual(router.location().url, "/");

  return app;
});

layer(
  browserAt(url, { isSignedIn: true, projects: withArcades(12).projects }),
  { buildPerTest: true }
)("one of many projects", (it) => {
  it.effect("lets the person open another one while it goes away", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(button("Delete project"));

      yield* app.type(projectKey, "kiosk");

      yield* Ref.set(mood, "late");

      yield* app.click(confirm);

      yield* TestClock.adjust("5 seconds");

      yield* leaveFor("/projects/arcade-12/flags");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(projectField).toHaveText("Arcade 12");
    })
  );
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "a project",
  (it) => {
    it.effect("has its new name in the navigation too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* renameProject(app);

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* app.expect(sections).toHaveText(/Corner shop/u);

        yield* visitProfile(app);

        yield* app.expect(name).toHaveValue("Corner shop");

        yield* app.expect(Locator.text("Name saved.")).toBeAbsent();
      })
    );

    it.effect("follows a new name from another person", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* changeElsewhere((louver) =>
          louver["projects.rename"]({
            name: NameSchema.make("Corner shop"),
            projectId: kiosk.id,
          })
        );

        yield* app.expect(name).toHaveValue("Corner shop");
      })
    );

    it.effect("says how much is in it, also after a change", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete project"));

        yield* app
          .expect(contents)
          .toHaveText("It has 0 flags in 2 environments.");

        yield* createNightCheckout;

        yield* app
          .expect(contents)
          .toHaveText("It has one flag in 2 environments.");
      })
    );

    it.effect("goes away with everything in it, and the start page opens", () =>
      deleteProject(Effect.void)
    );

    it.effect("does not show after that on the way back to its address", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* deleteProject(Effect.void);

        yield* Ref.set(mood, "late");

        yield* leaveFor(url);

        yield* app
          .expect(Locator.inside(sections, Locator.text("Kiosk")))
          .toBeAbsent();
      })
    );

    it.effect(
      "that somebody else deleted meanwhile leads to the start page",
      () =>
        deleteProject(
          asSomebodyElse((louver) =>
            louver["projects.delete"]({ projectId: kiosk.id })
          )
        )
    );

    it.effect("leads to the start page after a refusal before the answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* app.click(button("Delete project"));

        yield* app.type(projectKey, "kiosk");

        yield* TestClock.adjust("10 minutes");

        yield* Ref.set(mood, "late");

        yield* app.click(confirm);

        yield* Ref.set(mood, "closed");

        yield* comeBack;

        yield* app.expect(projectKey).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* lateAnswer;

        assert.strictEqual(router.location().url, "/");
      })
    );
  }
);

const created = entryOf(
  1,
  AuditEventSchema.cases["project.created"].make({
    key: kiosk.key,
    projectId: kiosk.id,
  })
);

layer(browserAt("/audit-log", { isSignedIn: true, log: logOf([created]) }))(
  "a project in the log of the installation",
  (it) => {
    it.effect("has its new name there at once", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(role("link", { name: "Kiosk" })).toExist();

        yield* router.push(
          AppRoute.Settings({
            params: { projectKey: kiosk.key },
            search: { view: "project" },
          })
        );

        yield* renameProject(app);

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* router.push(AppRoute.InstallationLog());

        yield* app.expect(role("link", { name: "Corner shop" })).toExist();
      })
    );
  }
);

layer(browserAt(url, { isRefusing: true, isSignedIn: true }))(
  "a project whose admin lost the role a moment ago",
  (it) => {
    it.effect("stays, and keeps the name that the person typed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* renameProject(app);

        yield* app
          .expect(
            Locator.text(
              "Only admins of the project and owners can change this."
            )
          )
          .toExist();

        yield* app.expect(name).toHaveValue("Corner shop");
      })
    );
  }
);

layer(browserAt(url, { isSignedIn: true, user: jonas }))(
  "a project for an editor",
  (it) => {
    it.effect("shows the name and the key", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(role("button", { name: /kiosk/u })).toExist();

        yield* app.expect(name).toBeAbsent();

        yield* app.expect(button("Delete project")).toBeAbsent();
      })
    );
  }
);
