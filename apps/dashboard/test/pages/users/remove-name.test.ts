import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { lena, mira, tom } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, menuItem } from "#test/setup/pages/by-name.ts";

const { role } = HtmlLocator;

const tick = role("checkbox", { name: /^Also take the name out/u });

const askToRemove = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  { name }: Pick<typeof tom, "name">
) {
  yield* app.click(button(`Actions for ${name}`));

  yield* app.click(menuItem("Remove"));
});

const remove = button("Remove").pipe(Locator.inside(role("alertdialog")));

const removeWithName = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  person: Pick<typeof tom, "name">
) {
  yield* askToRemove(app, person);

  yield* app.click(tick);

  yield* app.click(remove);
});

const pageOfUsers = () =>
  browserAt("/users", {
    isSignedIn: true,
    log: logOf([
      entryOf(
        1,
        AuditEventSchema.cases["user.ownerSet"].make({
          owner: false,
          userId: tom.id,
          userName: tom.name,
        }),
        { actorId: lena.id }
      ),
      entryOf(2, AuditEventSchema.cases["mailBrand.saved"].make({}), {
        actorId: mira.id,
        actorName: mira.name,
      }),
    ]),
  });

const goToLog = Effect.gen(function* () {
  const router = yield* Router.Router;

  yield* router.navigate("/audit-log");
});

layer(pageOfUsers())("a user who is removed without the tick", (it) => {
  it.effect("keeps their name in the log", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* askToRemove(app, tom);

      yield* app.click(tick);

      yield* app.click(button("Cancel"));

      yield* askToRemove(app, tom);

      yield* app.expect(tick).toBeChecked(false);

      yield* app.click(remove);

      yield* goToLog;

      yield* app
        .expect(Locator.text(/took the owner role from Tom Keller/u))
        .toExist();
    })
  );
});

layer(pageOfUsers(), { buildPerTest: true })(
  "a user who is removed with the tick",
  (it) => {
    it.effect("has no name in the log any more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* removeWithName(app, tom);

        yield* app.expect(Locator.text("Tom Keller is removed.")).toExist();

        yield* goToLog;

        yield* app
          .expect(Locator.text(/took the owner role from a removed person/u))
          .toExist();
      })
    );

    it.effect("has no name in a log that does not load again", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const router = yield* Router.Router;
        const app = yield* openApp;
        const names = Locator.text(/Tom Keller|Mira Baumann/u);

        yield* goToLog;

        yield* app
          .expect(Locator.text(/took the owner role from Tom Keller/u))
          .toExist();

        yield* app.expect(Locator.text(/^Mira Baumann changed/u)).toExist();

        yield* router.navigate("/users");

        yield* removeWithName(app, tom);

        yield* app.expect(Locator.text("Tom Keller is removed.")).toExist();

        yield* Ref.set(mood, "late");

        yield* removeWithName(app, mira);

        yield* Ref.set(mood, "gone");

        yield* TestClock.adjust("10 seconds");

        yield* goToLog;

        yield* app
          .expect(Locator.text(/took the owner role from a removed person/u))
          .toExist();

        yield* app.expect(names).toBeAbsent();
      })
    );

    it.effect("keeps the tick while the server works and if it fails", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;

        yield* askToRemove(app, mira);

        yield* app.click(tick);

        yield* Ref.set(mood, "fading");

        yield* app.click(remove);

        yield* app.click(button("Cancel"));

        yield* askToRemove(app, mira);

        yield* app.expect(tick).toHaveAttribute("disabled");

        yield* app.expect(tick).toBeChecked();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(Locator.text(/^Louver did not answer/u)).toExist();

        yield* app.expect(tick).toBeChecked();
      })
    );

    it.effect("cannot get the tick while the server works", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;

        yield* askToRemove(app, mira);

        yield* Ref.set(mood, "late");

        yield* app.click(remove);

        yield* app.expect(tick).toHaveAttribute("disabled");

        yield* app.expect(tick).toBeChecked(false);

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(Locator.text(`${mira.name} is removed.`)).toExist();
      })
    );

    it.effect("is the only change that asks for it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button(`Actions for ${mira.name}`));

        yield* app.click(menuItem("Make owner"));

        yield* app.expect(tick).toBeAbsent();
      })
    );
  }
);
