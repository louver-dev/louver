import { assert, layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, returnMuchLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, jonas, kiosk, lena, personOf } from "#test/setup/kiosk.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { openDetails } from "#test/setup/pages/details-form.ts";
import {
  openPeople,
  personField,
  personIn,
  personSearch,
  pickPerson,
} from "#test/setup/pages/person-field.ts";

const crowd = Arr.makeBy(118, (index) => personOf(index + 1));

const members = Arr.map([jonas, ...crowd], ({ id }) =>
  MemberSchema.make({ projectId: kiosk.id, role: "editor", userId: id })
);

const peopleCalls = Effect.flatMap(ServerCalls, Ref.get).pipe(
  Effect.map(
    Arr.filter((call) => Arr.contains(["users.find", "users.names"], call))
  )
);

const maintainers = personIn("Maintainer");

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    members,
    projects: [kiosk, bakery],
    people: [lena, jonas, ...crowd],
  }),
  { buildPerTest: true }
)("the maintainer among 120 people", (it) => {
  it.effect("loads a part of them when the field opens, and at the end", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;

      yield* app.expect(personField("Maintainer")).toExist();

      const closed = yield* peopleCalls;

      yield* openPeople(app, "Maintainer");

      yield* app.expect(maintainers).toHaveCount(51);

      yield* app.expect(Locator.text("120 people")).toExist();

      const opened = yield* peopleCalls;

      yield* app.mounted(HtmlMount.OnScreen, true);

      yield* app.expect(maintainers).toHaveCount(101);

      const scrolled = yield* peopleCalls;

      assert.deepStrictEqual(
        [closed, opened, scrolled],
        [[], ["users.find"], ["users.find", "users.find"]]
      );
    })
  );

  it.effect("is found by name, and the field says when nobody fits", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;

      yield* openPeople(app, "Maintainer");

      yield* app.type(personSearch, "person-99@kiosk.example");

      yield* app.expect(maintainers).toBeAbsent();

      yield* app
        .expect(Locator.text("“person-99@kiosk.example” is not in a name."))
        .toExist();

      yield* app.type(personSearch, "person 99");

      yield* app.expect(Locator.text("1 of 120 people")).toExist();

      yield* app.keydown(personSearch, "Enter");

      yield* app.expect(personField("Maintainer")).toHaveText("Person 99");

      yield* openPeople(app, "Maintainer");

      yield* app.type(personSearch, "");

      yield* app.expect(maintainers).toHaveCount(52);

      yield* app
        .expect(personIn("Maintainer", "Person 99"))
        .toHaveAttribute("aria-selected", "true");
    })
  );

  it.effect(
    "keeps the name in a form, also when the server is gone later",
    () =>
      Effect.gen(function* () {
        const app = yield* openDetails;

        yield* pickPerson(app, "Maintainer", "person 117");

        yield* app.expect(personField("Maintainer")).toHaveText("Person 117");

        yield* returnMuchLater(app, "gone");

        yield* app.expect(personField("Maintainer")).toHaveText("Person 117");
      })
  );
});

layer(
  browserAt("/projects/kiosk/settings?view=members", {
    isSignedIn: true,
    people: [lena, jonas, ...crowd],
  }),
  { buildPerTest: true }
)("a new member among 119 people", (it) => {
  it.effect("shows with the email, and is also found by it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add member"));

      yield* openPeople(app, "Person");

      yield* app.type(personSearch, "zebra");

      yield* app
        .expect(Locator.text("“zebra” is not in a name or email."))
        .toExist();

      yield* app.type(personSearch, "person-117@kiosk.example");

      yield* app
        .expect(personIn("Person"))
        .toHaveText("Person 117 person-117@kiosk.example");

      yield* app.keydown(personSearch, "Enter");

      yield* app
        .expect(personField("Person"))
        .toHaveText("Person 117 person-117@kiosk.example");
    })
  );

  it.effect("is not on offer after Back, while the form stays", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* leaveFor("/projects/kiosk/settings?view=members&env=staging");

      yield* app.click(button("Add member"));

      yield* openPeople(app, "Person");

      yield* app.expect(personIn("Person", /^Person 1 /u)).toExist();

      yield* router.back;

      yield* app.expect(personIn("Person")).toBeAbsent();

      yield* app.expect(personField("Person")).toExist();
    })
  );
});
