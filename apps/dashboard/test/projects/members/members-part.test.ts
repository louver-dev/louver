import { layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import { expect } from "vite-plus/test";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, members, mira, tom } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { personField, pickPerson } from "#test/setup/pages/person-field.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings?view=members";
const row = (name: string) => role("row", { name: new RegExp(name, "u") });
const roleOfMira = label("Role of Mira Baumann");
const roleOfJonas = label("Role of Jonas Öztürk");

const memberIs = (userId: string, as: "admin" | "viewer") =>
  MemberSchema.make({
    projectId: kiosk.id,
    role: as,
    userId: UserIdSchema.make(userId),
  });

const addPerson = Locator.inside(role("dialog"), button("Add member"));

const person = personField("Person");

const addSomebody = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  { name }: typeof tom
) {
  yield* app.click(button("Add member"));

  yield* pickPerson(app, "Person", name);
});

const forAdmin = browserAt(url, {
  isSignedIn: true,
  members: [memberIs(jonas.id, "admin"), memberIs(mira.id, "viewer")],
  user: jonas,
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "the members of a project",
  (it) => {
    it.effect("get a role at once, and the old one if the server fails", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.expect(row("Lena")).toHaveText(/Owner, can do everything/u);

        yield* app.change(roleOfMira, "editor");

        yield* app.expect(roleOfMira).toHaveValue("editor");

        yield* Ref.set(mood, "fading");

        yield* app.change(roleOfMira, "admin");

        yield* app.expect(roleOfMira).toHaveValue("admin");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(roleOfMira).toHaveValue("editor");

        yield* app
          .expect(
            Locator.text(
              /^Louver did not answer\. Your change for “Mira Baumann”/u
            )
          )
          .toExist();
      })
    );

    it.effect("get a new one, until nobody is left to add", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Add member"));

        yield* app.click(addPerson);

        yield* app.expect(Locator.text("Choose a person.")).toExist();

        yield* pickPerson(app, "Person", "tom@kiosk");

        yield* app.click(addPerson);

        yield* app.expect(role("dialog")).toBeAbsent();

        yield* app.expect(label("Role of Tom Keller")).toHaveValue("viewer");

        yield* app.click(button("Add member"));

        yield* app
          .expect(role("link", { name: "Go to the users" }))
          .toHaveAttribute("href", "/users");
      })
    );

    it.effect("lose the project after a question", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Remove: Mira Baumann"));

        yield* app.click(button("Remove"));

        yield* app.expect(row("Mira")).toBeAbsent();

        yield* app.expect(role("heading", { name: "Members 2" })).toBeFocused();
      })
    );
  }
);

layer(
  browserAt(url, { isSignedIn: true, latecomer: memberIs(tom.id, "admin") })
)("a person whom somebody else added a moment ago", (it) => {
  it.effect("keeps the role, and the page says which one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* addSomebody(app, tom);

      yield* app.click(addPerson);

      yield* app
        .expect(
          Locator.text(
            "“Tom Keller” is already a member, with the role “Admin”."
          )
        )
        .toExist();

      yield* app.expect(role("dialog")).toBeAbsent();

      yield* app.expect(label("Role of Tom Keller")).toHaveValue("admin");
    })
  );
});

const withTwoToAdd = {
  isSignedIn: true,
  members: [memberIs(jonas.id, "admin")],
};

const tomComesLate = (news: RegExp) =>
  Effect.gen(function* () {
    const app = yield* openApp;

    yield* addSomebody(app, tom);

    yield* closeEarly(app, addPerson);

    yield* addSomebody(app, mira);

    yield* lateAnswer;

    yield* app.expect(Locator.text(news)).toExist();

    yield* app.expect(person).toHaveText(`${mira.name} ${mira.email}`);

    yield* app.expect(role("alert")).toHaveText("");
  });

layer(browserAt(url, withTwoToAdd))(
  "a person who becomes a member after the form closed",
  (it) => {
    it.effect("leaves the form for the next person as it is", () =>
      tomComesLate(/^“Tom Keller” is a member now\.$/u)
    );
  }
);

layer(browserAt(url, { isSignedIn: true }))(
  "the last person to add, who becomes a member while somebody picks another role",
  (it) => {
    it.effect("has the first role, and the form stays for the other one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const asAdmin = role("radio", { name: /^Admin/u });

        yield* addSomebody(app, tom);

        yield* closeEarly(app, addPerson);

        yield* addSomebody(app, tom);

        yield* app.change(asAdmin, "admin");

        yield* lateAnswer;

        yield* app.expect(asAdmin).toBeChecked();

        yield* app.click(addPerson);

        yield* app
          .expect(
            Locator.text(
              "“Tom Keller” is already a member, with the role “Viewer”."
            )
          )
          .toExist();

        yield* app.click(button("Add member"));

        yield* app.expect(role("dialog")).toHaveText(/Everybody/u);
      })
    );
  }
);

layer(
  browserAt(url, { ...withTwoToAdd, latecomer: memberIs(tom.id, "admin") })
)("a person who was a member already when the form closed", (it) => {
  it.effect("leaves the form for the next person as it is", () =>
    tomComesLate(/^“Tom Keller” is already a member/u)
  );
});

layer(browserAt(url, { ...withTwoToAdd, isRefusing: true }))(
  "a person whom the server refused after the form closed",
  (it) => {
    it.effect("leaves the form for the next person as it is", () =>
      tomComesLate(/^“Tom Keller” was not added\. Only admins/u)
    );
  }
);

layer(browserAt(url, { ...withTwoToAdd, isRefusing: true }))(
  "a person whom the server refused",
  (it) => {
    it.effect("is not picked any more after the form closed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addSomebody(app, tom);

        yield* app.click(addPerson);

        yield* app.expect(role("alert")).toHaveText(/^Only admins/u);

        yield* app.click(button("Cancel"));

        yield* app.click(button("Add member"));

        yield* app.expect(person).toHaveText("Choose a person");
      })
    );
  }
);

layer(
  browserAt(url, {
    isSignedIn: true,
    members: [...members, memberIs("nobody", "viewer")],
  })
)("a member whose account is gone", (it) => {
  it.effect("shows as a removed person, who can lose the role", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Remove: Removed person"));

      yield* app.click(button("Remove"));

      yield* app.expect(row("Removed person")).toBeAbsent();
    })
  );
});

layer(forAdmin, { buildPerTest: true })("an admin", (it) => {
  it.effect("is asked before they lower their own role", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.change(roleOfJonas, "viewer");

      yield* app.click(button("Cancel"));

      yield* app.expect(roleOfJonas).toHaveValue("admin");

      yield* app.change(roleOfJonas, "viewer");

      yield* app.click(button("Change my role"));

      yield* app.expect(row("Jonas")).toHaveText(/\(you\).*Viewer/u);

      yield* app
        .expect(Locator.text(/^You can only read these settings\./u))
        .toExist();

      yield* app.expect(button("Add member")).toBeAbsent();

      yield* app.expect(role("heading", { name: "Members 3" })).toBeFocused();
    })
  );

  it.effect("has their own new role at once, and the old one if it fails", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.change(roleOfJonas, "viewer");

      yield* Ref.set(mood, "fading");

      yield* app.click(button("Change my role"));

      yield* app.expect(button("Add member")).toBeAbsent();

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(button("Add member")).toExist();

      yield* app.click(button("Cancel"));

      yield* app.expect(roleOfJonas).toHaveValue("admin");
    })
  );

  it.effect("gets to the start page after they left the project", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(button("Remove: Jonas Öztürk"));

      yield* app.click(button("Leave project"));

      yield* app.expect(row("Jonas")).toBeAbsent();

      expect(router.location().url).toBe("/");
    })
  );
});
