import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { AppRoute } from "#dashboard/routes.ts";
import { changeElsewhere, leaveFor } from "#test/setup/away.ts";
import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf, jonas, lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { projectField, withArcades } from "#test/setup/pages/project-list.ts";
import { signInAs } from "#test/setup/pages/sign-in.ts";

const { role } = HtmlLocator;

const kioskSettings = "/projects/kiosk/settings?view=project";
const nameField = role("textbox", { name: "Name" });
const sections = role("navigation", { name: "Sections" });
const nameInMenu = Locator.inside(sections, Locator.text("Kiosk"));

const feel = (mood: Mood) =>
  Effect.flatMap(ServerMood, (server) => Ref.set(server, mood));

const eleven = withArcades(10);

const asOwner = { isSignedIn: true, projects: eleven.projects };

const ten = {
  ...eleven,
  members: Arr.map(
    Arr.filter(eleven.members, ({ projectId }) => projectId !== arcadeOf(1).id),
    (member) => ({ ...member, role: "admin" as const })
  ),
};

const getFirstArcade = changeElsewhere((louver) =>
  louver["members.set"]({
    projectId: arcadeOf(1).id,
    role: "editor",
    userId: jonas.id,
  })
);

layer(browserAt(kioskSettings, ten), { buildPerTest: true })(
  "an open page whose project leaves the first ten",
  (it) => {
    it.effect.each(["hesitant", "keyless"] as const)(
      "keeps what the person typed while the server is %s",
      (mood) =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.type(nameField, "Night kiosk");

          yield* feel(mood);

          yield* getFirstArcade;

          yield* app.expect(projectField).toHaveText("Kiosk");

          yield* app.expect(nameField).toHaveValue("Night kiosk");
        })
    );
  }
);

layer(browserAt("/projects/kiosk/flags", asOwner), { buildPerTest: true })(
  "the last project of a person, when somebody else signs in",
  (it) => {
    it.effect("does not show in the tab any more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const { current } = yield* PageLoads;

        yield* app.expect(projectField).toHaveText("Kiosk");

        yield* leaveFor("/profile");

        const { state, url } = current();

        yield* leaveFor("/sign-in");

        yield* signInAs(app, jonas);

        const history = Router.memoryHistory(url);

        history.replace(url, state);

        yield* feel("late");

        const next = yield* openApp.pipe(
          Effect.provide(Router.memory({ history, routes: AppRoute }))
        );

        yield* next.expect(nameInMenu).toBeAbsent();

        yield* TestClock.adjust("30 seconds");

        yield* next.expect(nameInMenu).toBeAbsent();

        yield* next.expect(Locator.text(jonas.name)).toExist();

        yield* next.expect(Locator.text(lena.name)).toBeAbsent();
      })
    );
  }
);
