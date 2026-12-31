import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, lena, mira, personOf } from "#test/setup/kiosk.ts";
import type { Start } from "#test/setup/louver.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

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
const status = role("status").pipe(Locator.inside(menu));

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
