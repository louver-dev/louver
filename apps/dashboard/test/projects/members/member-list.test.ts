import { expect, layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp, openAppIn } from "#test/setup/browser.ts";
import { jonas, kiosk, lena, personOf } from "#test/setup/kiosk.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { askTwiceForMore, scrollThrough } from "#test/setup/pages/long-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const address = "/projects/kiosk/settings?view=members";

const member = (number: number) =>
  role("rowheader", { name: new RegExp(`person-${number}@`, "u") });

const own = (lastName: string) =>
  role("rowheader", { name: new RegExp(`${lastName} \\(you\\)`, "u") });

const more = button("Show more members");
const search = role("searchbox", { name: "Search members" });
const clear = button("Clear the search").pipe(Locator.inside(role("search")));

const memberOf = ({ id }: typeof jonas, as: "admin" | "viewer" = "viewer") =>
  MemberSchema.make({ projectId: kiosk.id, role: as, userId: id });

const crowdOf = (size: number) =>
  Arr.makeBy(size, (index) => personOf(index + 1));

const teamOf = (size: number) => ({
  isSignedIn: true,
  members: [
    ...Arr.map(crowdOf(size), (person) => memberOf(person)),
    memberOf(jonas),
  ],
  people: [lena, jonas, ...crowdOf(size)],
});

const many = teamOf(120);

layer(browserAt("/"))("the end of a list of too many members", (it) => {
  it.effect.each([
    ["en", "This list ends after 50 members. Search to find the others."],
    [
      "de",
      "Die Liste endet nach 50 Mitgliedern. Die übrigen findest du mit der Suche.",
    ],
  ] as const)("says how to find the rest in %s", ([language, text]) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EndOfList, { language, of: "members" });

      yield* play.expect(Locator.text(text)).toExist();
    })
  );
});

layer(browserAt(address, teamOf(8)))("a list of ten members", (it) => {
  it.effect("shows all of them, without a number or a search", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(member(8)).toExist();

      yield* app.expect(heading("Members")).toExist();

      yield* app.expect(search).toBeAbsent();
    })
  );
});

layer(browserAt(address, teamOf(8)))(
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

layer(browserAt(`${address}&query=person-8`, teamOf(8)))(
  "a link to a search in ten members",
  (it) => {
    it.effect("has the search, also after somebody clears it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(member(8)).toExist();

        yield* app.expect(member(1)).toBeAbsent();

        yield* app.click(clear);

        yield* app.expect(member(1)).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );
  }
);

layer(browserAt(address, many), { buildPerTest: true })(
  "a long list of members",
  (it) => {
    it.effect("draws the first members, and more as a person scrolls on", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading("Members 122")).toExist();

        yield* app
          .expect(role("table"))
          .toHaveAttribute("aria-rowcount", "123");

        yield* scrollThrough(app, { more, ends: [48, 98, 120], row: member });
      })
    );

    it.effect("is as long as before when a person comes back much later", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(more);

        yield* app.expect(member(98)).toExist();

        yield* leaveFor("/profile");

        yield* TestClock.adjust("10 minutes");

        yield* router.back;

        yield* app.expect(member(98)).toExist();
      })
    );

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

    it.effect("says that nobody fits, and shows everybody again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(search, "nobody");

        yield* app.expect(heading("No member found")).toExist();

        yield* app.expect(heading("Members 122")).toExist();

        yield* app.click(clear);

        yield* app.expect(member(2)).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );

    it.effect("asks the server once for each text", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;

        yield* app.expect(member(2)).toExist();

        yield* Ref.set(calls, []);

        yield* app.type(search, "117");

        yield* app.expect(member(117)).toExist();

        const all = yield* Ref.get(calls);

        expect(all).toStrictEqual(["users.ofProject"]);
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

layer(browserAt(address, many))("a list of members with the keyboard", (it) => {
  it.effect("goes on with a button, and leads to the next member", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* askTwiceForMore(app, {
        more,
        row: (number) => member(number - 2),
      });
    })
  );
});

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
