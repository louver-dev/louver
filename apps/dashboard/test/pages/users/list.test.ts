import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { KeepRoom } from "#dashboard/projects/components/keep-room.ts";
import { leaveFor, retryWhenWell, visitProfile } from "#test/setup/away.ts";
import {
  alert,
  browserAt,
  openApp,
  openAppIn,
  openUsers,
  savedPage,
} from "#test/setup/browser.ts";
import { jonas, lena, personOf } from "#test/setup/kiosk.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, menuItem } from "#test/setup/pages/by-name.ts";
import { askTwiceForMore, scrollThrough } from "#test/setup/pages/long-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const person = (number: number) => button(`Actions for Person ${number}`);
const more = button("Show more users");
const search = role("searchbox", { name: "Search users" });
const clear = button("Clear the search").pipe(Locator.inside(role("search")));
const notice = Locator.text(english.text("connection.cannotSearch"));

const everyone = [lena, ...Arr.makeBy(120, (index) => personOf(index + 1))];
const many = { isSignedIn: true, people: everyone };

layer(browserAt("/"))("the end of a list of too many users", (it) => {
  it.effect.each([
    ["en", "This list ends after 50 users. Search to find the others."],
    [
      "de",
      "Die Liste endet nach 50 Nutzern. Die übrigen findest du mit der Suche.",
    ],
  ] as const)("says how to find the rest in %s", ([language, text]) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EndOfList, { language, of: "users" });

      yield* play.expect(Locator.text(text)).toExist();

      yield* play.expect(more).toBeAbsent();
    })
  );
});

layer(browserAt("/users", many), { buildPerTest: true })(
  "a long list of users",
  (it) => {
    it.effect("draws the first users, and more as a person scrolls on", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(heading("All users 121")).toExist();

        yield* scrollThrough(app, { more, ends: [49, 99, 120], row: person });
      })
    );

    it.effect("tells a screen reader how long the whole list is", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app
          .expect(role("table"))
          .toHaveAttribute("aria-rowcount", "122");
      })
    );

    it.effect(
      "goes on with a button, and leads the keyboard to the next user",
      () =>
        Effect.gen(function* () {
          const app = yield* openUsers;

          yield* askTwiceForMore(app, {
            more,
            row: (number) => person(number - 1),
          });
        })
    );

    it.effect("is as long as before when a person comes back much later", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const router = yield* Router.Router;

        yield* app.click(more);

        yield* app.expect(person(99)).toExist();

        yield* leaveFor("/profile");

        yield* TestClock.adjust("10 minutes");

        yield* router.back;

        yield* app.expect(person(99)).toExist();
      })
    );

    it.effect("ends the way back only when all of them are there", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const router = yield* Router.Router;
        const server = yield* ServerMood;

        yield* app.click(more);

        yield* app.expect(person(99)).toExist();

        yield* leaveFor("/profile");

        yield* TestClock.adjust("10 minutes");

        yield* Ref.set(server, "late");

        yield* router.back;

        const settling = yield* router.settled.pipe(
          Stream.filter(({ location }) => location.url === "/users"),
          Stream.runHead,
          Effect.forkChild
        );

        yield* app.expect(person(99)).toBeAbsent();

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(person(99)).toBeAbsent();

        expect(settling.pollUnsafe()).toBeUndefined();

        yield* TestClock.adjust("1 minute");

        yield* app.mounted(KeepRoom, true);

        yield* Fiber.join(settling);

        yield* app.expect(person(99)).toExist();
      })
    );

    it.effect("is not kept for the way back", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(person(2)).toExist();

        yield* visitProfile(app);

        const saved = yield* savedPage;

        expect(saved).toContain("UsersOverview");

        expect(saved).not.toContain("Person 2");
      })
    );

    it.effect("still has the next user after one is removed", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(person(50)).toBeAbsent();

        yield* app.click(person(3));

        yield* app.click(menuItem("Remove"));

        yield* app.click(
          button("Remove").pipe(Locator.inside(role("alertdialog")))
        );

        yield* app.expect(heading("All users 120")).toBeFocused();

        yield* app.expect(person(3)).toBeAbsent();

        yield* app.expect(person(50)).toExist();
      })
    );
  }
);

layer(browserAt("/users", many), { buildPerTest: true })(
  "the search for a user",
  (it) => {
    it.effect(
      "finds one that is not on the page, and stays in the address",
      () =>
        Effect.gen(function* () {
          const app = yield* openUsers;
          const router = yield* Router.Router;

          yield* app.type(search, "person 117");

          yield* app.expect(person(117)).toExist();

          yield* app.expect(person(2)).toBeAbsent();

          expect(router.location().url).toBe("/users?query=person+117");

          yield* visitProfile(app);

          yield* app.expect(person(117)).toExist();

          yield* app.expect(search).toHaveValue("person 117");
        })
    );

    it.effect("says that nobody fits, and shows everyone again", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.type(search, "nobody");

        yield* app.expect(heading("No user found")).toExist();

        yield* app.expect(heading("All users 121")).toExist();

        yield* app.click(clear);

        yield* app.expect(person(2)).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );

    it.effect("keeps the users and the text without a connection", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const server = yield* ServerMood;

        yield* app.expect(person(2)).toExist();

        yield* Ref.set(server, "gone");

        yield* app.type(search, "117");

        yield* app.expect(notice).toExist();

        yield* app.expect(person(2)).toExist();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(person(2)).toBeAbsent();

        yield* app.expect(person(117)).toExist();

        yield* app.expect(notice).toBeAbsent();
      })
    );

    it.effect("asks the server once for each text", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const calls = yield* ServerCalls;

        yield* app.expect(person(2)).toExist();

        yield* Ref.set(calls, []);

        yield* app.type(search, "117");

        yield* app.expect(person(117)).toExist();

        const all = yield* Ref.get(calls);

        expect(all).toStrictEqual(["users.page"]);
      })
    );
  }
);

layer(browserAt("/users?query=PERSON-11", many), { buildPerTest: true })(
  "a link to a search for users",
  (it) => {
    it.effect.each([
      ["en", "11 of 121 users"],
      ["de", "11 von 121 Nutzern"],
    ] as const)("shows whose email fits in %s", ([language, count]) =>
      Effect.gen(function* () {
        const app = yield* openAppIn(language);

        yield* app.expect(Locator.text(count)).toExist();

        yield* app
          .expect(role("row", { name: /person-110@kiosk\.example/u }))
          .toExist();

        yield* app
          .expect(role("row", { name: /person-2@kiosk\.example/u }))
          .toBeAbsent();
      })
    );
  }
);

layer(browserAt("/profile", many), { buildPerTest: true })(
  "the list of users without an answer",
  (it) => {
    it.effect("offers to try again, and then has the users", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(heading("Profile")).toExist();

        yield* Ref.set(server, "gone");

        yield* leaveFor("/users");

        yield* app.expect(alert).toExist();

        yield* retryWhenWell(app);

        yield* app.expect(person(2)).toExist();

        yield* app.expect(alert).toBeAbsent();
      })
    );
  }
);

const zoe = Struct.assign(lena, { name: "Zoe" });

const ownLast = {
  isSignedIn: true,
  people: [zoe, ...Arr.makeBy(50, (index) => personOf(index + 1))],
  user: zoe,
};

layer(browserAt("/users", ownLast))(
  "a list whose only new user has no menu",
  (it) => {
    it.effect("leads the keyboard to the last menu", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(more);

        yield* app.expect(more).toBeAbsent();

        yield* app.expect(person(50)).toBeFocused();
      })
    );
  }
);

const twoOwners = {
  isSignedIn: true,
  people: [Struct.assign(jonas, { owner: true }), lena],
};

layer(browserAt("/users", twoOwners))(
  "the list of users of a person who is not an owner any more",
  (it) => {
    it.effect("goes away after a search that the server refuses", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(heading("All users 2")).toExist();

        yield* asSomebodyElse((client) =>
          client["users.setOwner"]({ owner: false, userId: lena.id })
        );

        yield* app.type(search, "jonas");

        yield* app.expect(notice).toBeAbsent();

        yield* TestClock.adjust("1 minute");

        yield* app.expect(heading("This page does not exist")).toExist();
      })
    );
  }
);
