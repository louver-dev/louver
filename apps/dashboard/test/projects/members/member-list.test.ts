import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp, openAppIn } from "#test/setup/browser.ts";
import { jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const { address, withRows } = lists.members;

const member = (number: number) => lists.members.row(number + 2);

const own = (lastName: string) =>
  role("rowheader", { name: new RegExp(`${lastName} \\(you\\)`, "u") });

const search = role("searchbox", { name: "Search members" });

const many = withRows(122);

layer(browserAt(address, withRows(10)))(
  "a list of members after a change on another page",
  (it) => {
    it.effect("has the new name of the person", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(own("Hofmann")).toExist();

        yield* leaveFor("/profile");

        yield* app.type(label("Name"), "Lena Hartwig");

        yield* app.click(button("Save name"));

        yield* app.expect(Locator.text("Name saved.")).toExist();

        yield* leaveFor(address);

        yield* app.expect(own("Hartwig")).toExist();
      })
    );
  }
);

layer(browserAt(address, many), { buildPerTest: true })(
  "a long list of members",
  (it) => {
    it.effect("still has the next member after one is removed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(member(49)).toBeAbsent();

        yield* app.click(button("Remove: Person 3"));

        yield* app.click(button("Remove"));

        yield* app.expect(heading("Members 121")).toBeFocused();

        yield* app.expect(member(3)).toBeAbsent();

        yield* app.expect(member(49)).toExist();
      })
    );

    it.effect("finds a member who is not on the page, and gives a role", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const roleOf117 = label("Role of Person 117");

        yield* app.type(search, "PERSON-117@");

        yield* app.change(roleOf117, "editor");

        yield* app.expect(roleOf117).toHaveValue("editor");

        yield* app.expect(member(2)).toBeAbsent();

        expect(router.location().url).toBe(
          "/projects/kiosk/settings?query=PERSON-117%40&view=members"
        );

        yield* visitProfile(app);

        yield* app.expect(roleOf117).toHaveValue("editor");

        yield* app.expect(search).toHaveValue("PERSON-117@");
      })
    );

    it.effect("finds the member once the server is back, all by itself", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "117");

        yield* app.expect(member(117)).toBeAbsent();

        yield* Ref.set(calls, []);

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(member(117)).toExist();

        const all = yield* Ref.get(calls);

        expect(all).not.toContain("members.ownRole");
      })
    );
  }
);

layer(browserAt("/projects/kiosk/settings", many))(
  "the settings of a project with many members",
  (it) => {
    it.effect("do not ask for the members as long as nobody opens them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;

        yield* app.expect(heading("Environments")).toExist();

        const all = yield* Ref.get(calls);

        expect(all).not.toContain("users.ofProject");
      })
    );
  }
);

const forViewer = { ...many, user: jonas };

layer(browserAt(`${address}&query=PERSON-11`, forViewer), {
  buildPerTest: true,
})("a viewer who searches for a member", (it) => {
  it.effect.each([
    ["en", "11 of 122 members"],
    ["de", "11 von 122 Mitgliedern"],
  ] as const)("sees whose email fits in %s", ([language, count]) =>
    Effect.gen(function* () {
      const app = yield* openAppIn(language);

      yield* app.expect(Locator.text(count)).toExist();

      yield* app.expect(member(110)).toExist();

      yield* app.expect(member(2)).toBeAbsent();
    })
  );

  it.effect("sees no project any more when somebody removed them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(member(110)).toExist();

      yield* asSomebodyElse((client) =>
        client["members.remove"]({ projectId: kiosk.id, userId: jonas.id })
      );

      yield* app.type(search, "person 2");

      yield* app.expect(heading("This page does not exist")).toExist();
    })
  );
});
