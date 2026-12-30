import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import { expect } from "vite-plus/test";

import { changeElsewhere, visitProfile } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { jonas, kiosk } from "../../setup/kiosk.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings?view=project";
const button = (name: string) => role("button", { name });
const name = role("textbox", { name: "Name" });
const projectKey = label("Enter kiosk to delete it");

const confirm = Locator.inside(role("dialog"), button("Delete project"));

const renameProject = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.type(name, "Corner shop");

  yield* app.click(button("Save name"));
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "a project",
  (it) => {
    it.effect("has its new name in the navigation too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* renameProject(app);

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* app
          .expect(role("navigation", { name: "Sections" }))
          .toHaveText(/Corner shop/u);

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

    it.effect("goes away with everything in it, and the start page opens", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(button("Delete project"));

        yield* app
          .expect(Locator.text(/^It has .+ in 2 environments\.$/u))
          .toExist();

        yield* app.type(projectKey, "kiosk");

        yield* app.click(confirm);

        yield* app.expect(projectKey).toBeAbsent();

        expect(router.location().url).toBe("/");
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
