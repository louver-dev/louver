import { expect, layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { changeElsewhere } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf, bakery, jonas, kiosk } from "#test/setup/kiosk.ts";
import { button, menuItem } from "#test/setup/pages/by-name.ts";
import {
  openProjects,
  projectField,
  projectIn,
  projectQuestions,
  withArcades,
} from "#test/setup/pages/project-list.ts";

const params = { projectKey: kiosk.key };
const inBakery = { params: { projectKey: bakery.key } };

const both = {
  isSignedIn: true,
  members: Arr.map([kiosk, bakery], ({ id }) =>
    MemberSchema.make({ projectId: id, role: "editor", userId: jonas.id })
  ),
  projects: [kiosk, bakery],
  user: jonas,
};

const search = { query: "checkout" };
const flags = AppRoute.Flags.href({ params, search });

layer(browserAt(flags, both), { buildPerTest: true })(
  "a person with two projects",
  (it) => {
    it.effect("opens the same area of the other project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(button("Project Kiosk"));

        yield* app
          .expect(menuItem("Kiosk"))
          .toHaveAttribute("aria-current", "true");

        yield* app
          .expect(menuItem("Bakery"))
          .toHaveAttribute("href", AppRoute.Flags.href(inBakery));

        yield* app.expect(menuItem("New project")).toBeAbsent();

        yield* router.push(AppRoute.Settings({ params }));

        yield* app.expect(menuItem("Bakery")).toBeAbsent();

        yield* app.click(button("Project Kiosk"));

        yield* app
          .expect(menuItem("Bakery"))
          .toHaveAttribute("href", AppRoute.Settings.href(inBakery));
      })
    );

    it.effect("stays in the project on a page without one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.push(AppRoute.Segments(inBakery));

        yield* app.expect(button("Project Bakery")).toExist();

        yield* router.push(AppRoute.Profile());

        yield* app.click(button("Project Bakery"));

        yield* app
          .expect(menuItem("Kiosk"))
          .toHaveAttribute("href", AppRoute.Flags.href({ params }));
      })
    );
  }
);

const access = (to: typeof kiosk) => ({
  projectId: to.id,
  userId: jonas.id,
});

layer(browserAt(flags, both), { buildPerTest: true })(
  "the menu of a person who loses a project and gets it back",
  (it) => {
    it.effect.each([kiosk, bakery])("is closed for $name", (lost) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Project Kiosk"));

        yield* app.expect(menuItem("Bakery")).toExist();

        yield* changeElsewhere((louver) =>
          louver["members.remove"](access(lost))
        );

        yield* app.expect(button("Project Kiosk")).toBeAbsent();

        yield* changeElsewhere((louver) =>
          louver["members.set"]({ ...access(lost), role: "editor" })
        );

        yield* app
          .expect(button("Project Kiosk"))
          .toHaveAttribute("aria-expanded", "false");
      })
    );
  }
);

const single = { isSignedIn: true, user: jonas };

layer(browserAt(flags, single), { buildPerTest: true })(
  "a person with one project",
  (it) => {
    it.effect("has nothing to pick", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(HtmlLocator.role("list", { name: "Project Kiosk" }))
          .toExist();

        yield* app.expect(button("Project Kiosk")).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flags, { isSignedIn: true }), { buildPerTest: true })(
  "an owner",
  (it) => {
    it.effect("creates another project from the menu", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Project Kiosk"));

        yield* app
          .expect(menuItem("New project"))
          .toHaveAttribute("href", AppRoute.NewProject.href());
      })
    );
  }
);

const newProject = HtmlLocator.role("link", { name: "New project" });

layer(
  browserAt(flags, { isSignedIn: true, projects: withArcades(12).projects }),
  { buildPerTest: true }
)("an owner with 13 projects", (it) => {
  it.effect("creates another project from below the list", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* openProjects(app);

      yield* app
        .expect(newProject)
        .toHaveAttribute("href", AppRoute.NewProject.href());
    })
  );
});

const withEleven = { isSignedIn: true, projects: withArcades(10).projects };
const withTen = { isSignedIn: true, projects: withArcades(9).projects };

layer(browserAt(flags, withTen), { buildPerTest: true })(
  "an owner with ten projects",
  (it) => {
    it.effect("gets the menu without another question", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const before = yield* projectQuestions;

        yield* app.click(button("Project Kiosk"));

        yield* app.expect(menuItem(/./u)).toHaveCount(11);

        const after = yield* projectQuestions;

        expect([before, after]).toStrictEqual([
          ["projects.page"],
          ["projects.page"],
        ]);
      })
    );

    it.effect("gets a list in place of the open menu with one more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Project Kiosk"));

        yield* changeElsewhere((louver) =>
          louver["projects.create"]({ key: bakery.key, name: bakery.name })
        );

        yield* app.expect(projectField).toHaveText("Kiosk");

        yield* app.expect(menuItem("Kiosk")).toBeAbsent();

        yield* app.expect(projectIn()).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flags, withEleven), { buildPerTest: true })(
  "an owner with eleven projects",
  (it) => {
    it.effect("gets a menu in place of the open list with one less", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* openProjects(app);

        yield* changeElsewhere((louver) =>
          louver["projects.delete"]({ projectId: arcadeOf(3).id })
        );

        yield* app.expect(projectField).toBeAbsent();

        yield* app
          .expect(button("Project Kiosk"))
          .toHaveAttribute("aria-expanded", "false");
      })
    );

    it.effect("does not open the menu again by itself", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* changeElsewhere((louver) =>
          louver["projects.delete"]({ projectId: arcadeOf(3).id })
        );

        yield* app.click(button("Project Kiosk"));

        yield* changeElsewhere((louver) =>
          louver["projects.create"]({ key: bakery.key, name: bakery.name })
        );

        yield* app.expect(projectField).toExist();

        yield* changeElsewhere((louver) =>
          louver["projects.delete"]({ projectId: arcadeOf(4).id })
        );

        yield* app
          .expect(button("Project Kiosk"))
          .toHaveAttribute("aria-expanded", "false");
      })
    );
  }
);
