import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Struct from "effect/Struct";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { KeepRoom } from "#dashboard/projects/components/keep-room.ts";
import { AppRoute } from "#dashboard/routes.ts";
import {
  changeElsewhere,
  leaveFor,
  retryWhenWell,
  visitProfile,
} from "#test/setup/away.ts";
import {
  alert,
  browserAt,
  openApp,
  openUsers,
  savedPage,
} from "#test/setup/browser.ts";
import { jonas, lena, personOf } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading, menuItem } from "#test/setup/pages/by-name.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const person = (number: number) => lists.users.row(number + 1);
const more = button("Show more users");
const search = role("searchbox", { name: "Search users" });
const notice = Locator.text(english.text("connection.cannotSearch"));

const many = lists.users.withRows(121);

layer(browserAt("/users", many), { buildPerTest: true })(
  "a long list of users",
  (it) => {
    it.effect("has the email of each user", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app
          .expect(role("row", { name: /person-2@kiosk\.example/u }))
          .toExist();
      })
    );

    it.effect("has the menu of a user closed after Back", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const router = yield* Router.Router;
        const menu = button("Actions for Person 2");

        yield* router.push(AppRoute.Users({ search: { query: "person" } }));

        yield* app.click(menu);

        yield* app.expect(menu).toHaveAttribute("aria-expanded", "true");

        yield* router.back;

        yield* app.expect(menu).toHaveAttribute("aria-expanded", "false");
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

const setOwner = (owner: boolean) =>
  changeElsewhere((louver) =>
    louver["users.setOwner"]({ owner, userId: jonas.id })
  );

layer(browserAt("/users", twoOwners), { buildPerTest: true })(
  "an open menu of a user",
  (it) => {
    it.effect.each(["lena", "nobody"])(
      "is closed when the user comes back after a search for %s",
      (query) =>
        Effect.gen(function* () {
          const app = yield* openUsers;
          const router = yield* Router.Router;
          const menu = button("Actions for Jonas Öztürk");

          yield* app.click(menu);

          yield* app.expect(menuItem("Remove")).toExist();

          yield* router.push(AppRoute.Users({ search: { query } }));

          yield* app.expect(menu).toBeAbsent();

          yield* router.back;

          yield* app.expect(menu).toExist();

          yield* app.expect(menuItem("Remove")).toBeAbsent();
        })
    );

    it.effect("is closed when the user has actions again", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;
        const menu = button("Actions for Lena Hofmann");

        yield* app.click(menu);

        yield* app.expect(menuItem("Remove")).toExist();

        yield* setOwner(false);

        yield* app.expect(menu).toBeAbsent();

        yield* setOwner(true);

        yield* app.expect(menu).toExist();

        yield* app.expect(menuItem("Remove")).toBeAbsent();
      })
    );

    it.effect("stays open when only the actions in it change", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button("Actions for Jonas Öztürk"));

        yield* app.expect(menuItem("Take owner rights away")).toExist();

        yield* setOwner(false);

        yield* app.expect(menuItem("Make owner")).toExist();
      })
    );
  }
);
