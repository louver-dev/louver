import { layer } from "@effect/vitest";
import { MemberSchema } from "@louver/contracts/project/member";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { returnLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import {
  bakery,
  jonas,
  kiosk,
  lena,
  mira,
  personOf,
} from "#test/setup/kiosk.ts";
import type { Start } from "#test/setup/louver.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const log = "/projects/kiosk/audit-log";
const outsider = personOf(117);

const outsideProject = {
  isSignedIn: true,
  outsider: outsider.id,
  people: [lena, jonas, ...Arr.makeBy(118, (index) => personOf(index + 1))],
} satisfies Start;

const menu = role("dialog", { name: "Person" });
const list = role("list").pipe(Locator.inside(menu));
const option = (name: string) => role("checkbox", { name });
const searchBox = label("Search Person").pipe(Locator.inside(menu));
const status = role("status").pipe(Locator.inside(menu));

const inBoth = {
  isSignedIn: true,
  members: Arr.map([kiosk, bakery], ({ id }) =>
    MemberSchema.make({ projectId: id, role: "viewer", userId: jonas.id })
  ),
  projects: [kiosk, bakery],
  user: jonas,
} satisfies Start;

const renameTo = (name: string) =>
  asSomebodyElse((louver) =>
    louver["users.rename"]({ name: NameSchema.make(name) })
  ).pipe(Effect.andThen(TestClock.adjust("5 seconds")));

const renameElsewhere = renameTo("Lena Hartwig");

const renameLena = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const router = yield* Router.Router;

  yield* router.navigate("/profile");

  yield* app.type(label("Name"), "Lena Hartwig");

  yield* app.click(button("Save name"));

  yield* app.expect(button("Lena Hartwig")).toExist();
});

layer(
  browserAt(
    `${log}?person=${outsider.id}&person=${outsider.id}`,
    outsideProject
  )
)("a link that has somebody from outside the project twice", (it) => {
  it.effect("names them once for an owner, and does not count them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Person, Person 117"));

      yield* app
        .expect(list)
        .toHaveText(/^Person 117Jonas ÖztürkLena HofmannPerson 1Person 2/u);

      yield* app.expect(status).toHaveText("69 more. Search to find them.");
    })
  );
});

layer(
  browserAt(`${log}?person=${outsider.id}`, { ...outsideProject, user: jonas })
)("a link to somebody from outside the project", (it) => {
  it.effect("has no name for a member", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(button("Person, Removed person")).toExist();
    })
  );
});

layer(browserAt("/projects/bakery/audit-log", inBoth), { buildPerTest: true })(
  "a member of two projects",
  (it) => {
    it.effect("sees no name in one that only the other one answered", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.expect(button("Person, Lena Hofmann")).toExist();

        yield* Ref.set(mood, "late");

        yield* router.navigate(`/projects/bakery/audit-log?person=${lena.id}`);

        yield* app.click(button("Person, Loading"));

        yield* app.expect(button("Person, Loading")).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(button("Person, Lena Hofmann")).toExist();
      })
    );

    it.effect("sees none of them after Back with an open menu", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* router.navigate("/projects/bakery/flags");

        yield* Ref.set(mood, "late");

        yield* router.navigate(`/projects/bakery/audit-log?person=${lena.id}`);

        yield* app.expect(button("Person, Loading")).toExist();

        yield* Ref.set(mood, "well");

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.click(button("Person, Lena Hofmann"));

        yield* app.expect(option("Lena Hofmann")).toExist();

        yield* Ref.set(mood, "late");

        yield* router.back;

        yield* app.expect(menu).toBeAbsent();

        yield* app.expect(button("Person, Loading")).toExist();
      })
    );
  }
);

layer(
  browserAt(log, {
    isSignedIn: true,
    people: [lena, jonas, ...Arr.makeBy(60, (index) => personOf(index + 1))],
  })
)("a new name that is not among the first ones", (it) => {
  it.effect("is there for an owner once the menu opens, and stays", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(button("Person"));

      yield* app.expect(option(jonas.name)).toExist();

      yield* app.click(button("Person"));

      yield* router.navigate(`${log}?person=${lena.id}`);

      yield* app.expect(button("Person, Lena Hofmann")).toExist();

      yield* renameTo("Zora Hartwig");

      yield* app.click(button("Person, Lena Hofmann"));

      yield* app.expect(option("Zora Hartwig")).toExist();

      yield* app.click(button("Person, Zora Hartwig"));

      yield* router.navigate(`/audit-log?person=${lena.id}`);

      yield* app.expect(menu).toBeAbsent();

      yield* app.expect(button("Person, Zora Hartwig")).toExist();
    })
  );
});

layer(browserAt(log, { isSignedIn: true }), { buildPerTest: true })(
  "the names in the filter for people",
  (it) => {
    it.effect("load before the log says that somebody is removed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* app.expect(button("Person")).toExist();

        yield* Ref.set(mood, "late");

        yield* router.navigate(`${log}?person=long-gone`);

        yield* app.expect(button("Person, Loading")).toExist();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(button("Person, Removed person")).toExist();
      })
    );

    it.effect("are new after somebody changed theirs", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.expect(button("Person, Lena Hofmann")).toExist();

        yield* renameLena(app);

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.expect(button("Person, Lena Hartwig")).toExist();
      })
    );

    it.effect("are new while the menu is open", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.click(button("Person, Lena Hofmann"));

        yield* Effect.andThen(renameElsewhere, returnLater);

        yield* app.expect(button("Person, Lena Hartwig")).toExist();

        yield* app.expect(option("Lena Hartwig")).toExist();
      })
    );

    it.effect("stay new when the person picks somebody else too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.navigate(`${log}?person=${lena.id}&person=${jonas.id}`);

        yield* app.expect(button("Person, 2 selected")).toExist();

        yield* renameElsewhere;

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.click(button("Person, Lena Hartwig"));

        yield* app.click(option(jonas.name));

        yield* app.expect(option("Lena Hartwig")).toExist();

        yield* app.expect(option("Lena Hofmann")).toBeAbsent();
      })
    );

    it.effect(
      "are new for a later pick, also after the person takes it back",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(button("Person"));

          yield* app.expect(option("Lena Hofmann")).toExist();

          yield* renameElsewhere;

          yield* app.click(option("Lena Hofmann"));

          yield* app.expect(button("Person, Lena Hartwig")).toExist();

          yield* app.click(option("Lena Hartwig"));

          yield* app.expect(button("Person")).toExist();

          yield* app.expect(option("Lena Hartwig")).toExist();
        })
    );

    it.effect("stay new after the search that found them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Person"));

        yield* app.expect(option("Lena Hofmann")).toExist();

        yield* renameElsewhere;

        yield* app.type(searchBox, "hartwig");

        yield* app.expect(option("Lena Hartwig")).toExist();

        yield* app.type(searchBox, "");

        yield* app.expect(option("Lena Hartwig")).toExist();
      })
    );

    it.effect("stay new after Back from an open menu, and Forward", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.navigate("/profile");

        yield* router.navigate(`${log}?person=${lena.id}`);

        yield* app.click(button("Person, Lena Hofmann"));

        yield* renameElsewhere;

        yield* app.type(searchBox, "hartwig");

        yield* app.expect(option("Lena Hartwig")).toExist();

        yield* router.back;

        yield* app.expect(label("Name")).toExist();

        yield* router.forward;

        yield* app.expect(button("Person, Lena Hartwig")).toExist();
      })
    );

    it.effect("stay in the search that found the old one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Person"));

        yield* app.type(searchBox, "hofmann");

        yield* app.expect(option("Lena Hofmann")).toExist();

        yield* renameElsewhere;

        yield* app.click(option("Lena Hofmann"));

        yield* app.expect(button("Person, Lena Hartwig")).toExist();

        yield* app.expect(option("Lena Hartwig")).toExist();
      })
    );

    it.effect("are new also for who is not picked", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(button("Person"));

        yield* app.expect(list).toHaveText(/Lena Hofmann/u);

        yield* renameLena(app);

        yield* router.navigate(`${log}?person=${mira.id}`);

        yield* app.click(button("Person, Mira Baumann"));

        yield* app.expect(list).toHaveText(/Lena Hartwig/u);
      })
    );
  }
);
