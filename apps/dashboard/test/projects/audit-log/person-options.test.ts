import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, lena, personOf } from "#test/setup/kiosk.ts";
import type { Start } from "#test/setup/louver.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";

const { label, role } = HtmlLocator;

const crowd = Arr.makeBy(118, (index) => personOf(index + 1));

const logAt = (search: string, start: Start = {}) =>
  browserAt(`/projects/kiosk/audit-log${search}`, {
    isSignedIn: true,
    people: [lena, jonas, ...crowd],
    ...start,
  });

const filter = (name: RegExp | string) =>
  role("button", { name }).pipe(
    Locator.inside(role("group", { name: "Filter" }))
  );

const menu = role("dialog", { name: "Person" });
const list = role("list").pipe(Locator.inside(menu));
const search = label("Search Person").pipe(Locator.inside(menu));
const box = (name: string) => role("checkbox", { name });

layer(logAt("?person=person-117"))("a link to one of 120 people", (it) => {
  it.effect("asks only for the name of this person", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(filter("Person, Person 117")).toExist();

      const calls = yield* Effect.flatMap(ServerCalls, Ref.get);

      assert.include(calls, "users.names");

      assert.notInclude(calls, "users.find");
    })
  );
});

layer(logAt("?person=person-117"), { buildPerTest: true })(
  "the filter of the log for people",
  (it) => {
    it.effect(
      "has the picked ones on top, and below the hits while a person types",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(filter("Person, Person 117"));

          yield* app
            .expect(list)
            .toHaveText(/^Person 117Jonas ÖztürkLena HofmannPerson 1Person 2/u);

          yield* app
            .expect(Locator.text("69 more. Search to find them."))
            .toExist();

          yield* app.type(search, "person 11");

          yield* app.expect(list).toHaveText(/^Person 11Person 110Person 111/u);

          yield* app.type(search, "person 116");

          yield* app.expect(list).toHaveText("Person 116Person 117");

          yield* app.click(box("Person 116"));

          yield* app.type(search, "lena");

          yield* app
            .expect(list)
            .toHaveText("Lena HofmannPerson 117Person 116");

          yield* app.type(search, "zebra");

          yield* app.expect(list).toHaveText("Person 117Person 116");

          yield* app
            .expect(Locator.text("Nothing found").pipe(Locator.inside(menu)))
            .toExist();
        })
    );

    it.effect(
      "leaves out a picked one who does not fit until the server has answered",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(filter("Person, Person 117"));

          yield* app.expect(box("Person 117")).toExist();

          yield* Ref.set(mood, "late");

          yield* app.type(search, "person 116");

          yield* app.expect(list).toBeAbsent();

          yield* app.expect(filter("Person, Person 117")).toExist();

          yield* TestClock.adjust("10 seconds");

          yield* app.expect(list).toHaveText("Person 116Person 117");

          yield* Ref.set(mood, "gone");

          yield* app.type(search, "person 115");

          yield* app
            .expect(
              Locator.text("Louver does not answer. Check your connection.")
            )
            .toExist();

          yield* app.expect(list).toBeAbsent();
        })
    );

    it.effect("moves a new pick to the top when it opens again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(filter("Person, Person 117"));

        yield* app.click(box("Lena Hofmann"));

        yield* app
          .expect(list)
          .toHaveText(/^Person 117Jonas ÖztürkLena HofmannPerson 1Person 2/u);

        yield* app.click(filter(/^Person, /u));

        yield* app.expect(menu).toBeAbsent();

        yield* app.click(filter(/^Person, /u));

        yield* app
          .expect(list)
          .toHaveText(/^Person 117Lena HofmannJonas ÖztürkPerson 1Person 2/u);
      })
    );

    it.effect("keeps its order when the person takes a pick back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(filter("Person, Person 117"));

        yield* app.click(box("Lena Hofmann"));

        yield* app.click(box("Person 117"));

        yield* app.expect(filter("Person, Lena Hofmann")).toExist();

        yield* app.expect(list).toHaveText(/^Person 117Jonas Öztürk/u);
      })
    );

    it.effect.each([
      { mood: "late", reason: "is on its way" },
      { mood: "gone", reason: "does not arrive" },
    ] as const)("shows the name of a pick also if it $reason", ({ mood }) =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const serverMood = yield* ServerMood;

        yield* app.click(filter("Person, Person 117"));

        yield* app.click(box("Person 117"));

        yield* Ref.set(serverMood, mood);

        yield* app.click(box("Lena Hofmann"));

        yield* app.click(filter("Person, Lena Hofmann"));

        yield* app.expect(menu).toBeAbsent();

        yield* app.expect(filter("Person, Lena Hofmann")).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(filter("Person, Lena Hofmann")).toExist();
      })
    );
  }
);

layer(logAt(""), { buildPerTest: true })(
  "the filter for people without a pick",
  (it) => {
    it.effect("says that it searches, and why it cannot", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const says = (text: string) =>
          app.expect(Locator.text(text).pipe(Locator.inside(menu))).toExist();

        yield* app.click(filter("Person"));

        yield* app.expect(box("Lena Hofmann")).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(search, "person 116");

        yield* says("Loading");

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(box("Person 116")).toExist();

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "person 117");

        yield* says("Louver does not answer. Check your connection.");
      })
    );

    it.effect("says once that nobody fits", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(filter("Person"));

        yield* app.type(search, "zebra");

        yield* app
          .expect(Locator.text("Nothing found").pipe(Locator.inside(menu)))
          .toHaveCount(1);
      })
    );
  }
);

layer(logAt("?person=person-117", { user: jonas }))(
  "the filter for people of somebody who is no owner",
  (it) => {
    it.effect("has the people of the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(filter("Person, Person 117"));

        yield* app.expect(box("Lena Hofmann")).toExist();
      })
    );
  }
);

layer(logAt("?person=long-gone"))("a link to a removed person", (it) => {
  it.effect("says so, and the person can take the pick back", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(filter("Person, Removed person"));

      yield* app.type(search, "lena");

      yield* app.expect(list).toHaveText("Lena HofmannRemoved person");

      yield* app.click(box("Removed person"));

      yield* app.expect(filter("Person")).toExist();

      yield* app.expect(list).toHaveText("Lena Hofmann");
    })
  );
});

layer(logAt(""), { buildPerTest: true })(
  "the filters of the log on a phone",
  (it) => {
    it.effect("search for people too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const sheet = role("dialog", { name: "Filter" });

        yield* app.click(role("button", { name: "Filter" }));

        yield* app.type(
          label("Search Person").pipe(Locator.inside(sheet)),
          "person 116"
        );

        yield* app.expect(box("Person 116")).toExist();

        yield* app.expect(box("Lena Hofmann")).toBeAbsent();
      })
    );

    it.effect("keep the name of a pick that the server is late with", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.click(role("button", { name: "Filter" }));

        yield* app.expect(box("Lena Hofmann")).toExist();

        yield* Ref.set(mood, "late");

        yield* app.click(box("Lena Hofmann"));

        yield* app.click(role("button", { name: "Show changes" }));

        yield* app.expect(filter("Person, Lena Hofmann")).toExist();
      })
    );
  }
);
