import { layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, jonas, kiosk } from "#test/setup/kiosk.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const item = (name: string) => HtmlLocator.role("menuitem", { name });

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
          .expect(item("Kiosk"))
          .toHaveAttribute("aria-current", "true");

        yield* app
          .expect(item("Bakery"))
          .toHaveAttribute("href", AppRoute.Flags.href(inBakery));

        yield* app.expect(item("New project")).toBeAbsent();

        yield* router.push(AppRoute.Settings({ params }));

        yield* app.expect(item("Bakery")).toBeAbsent();

        yield* app.click(button("Project Kiosk"));

        yield* app
          .expect(item("Bakery"))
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
          .expect(item("Kiosk"))
          .toHaveAttribute("href", AppRoute.Flags.href({ params }));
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
          .expect(item("New project"))
          .toHaveAttribute("href", AppRoute.NewProject.href());
      })
    );
  }
);
