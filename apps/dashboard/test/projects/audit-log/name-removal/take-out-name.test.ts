import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import type { Entry } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { role } = HtmlLocator;
const { cases } = AuditEventSchema;

const ada = { userId: UserIdSchema.make("ada"), userName: "Ada" };
const bob = { userId: UserIdSchema.make("bob"), userName: "Bob" };
const byAda = { actorId: ada.userId, actorName: ada.userName };

const pageOfLog = (entries: readonly Entry[], search = "") =>
  Layer.suspend(() =>
    browserAt(`/audit-log${search}`, { isSignedIn: true, log: logOf(entries) })
  );

const removals = pageOfLog([
  entryOf(1, cases["user.created"].make(ada)),
  entryOf(2, cases["user.renamed"].make(ada), byAda),
  entryOf(3, cases["user.removed"].make(bob)),
  entryOf(4, cases["user.removed"].make(ada)),
]);

const inQuestion = Locator.inside(role("alertdialog"));
const problem = role("alert").pipe(inQuestion);
const takeOut = button("Take out the name Ada");
const takeOutBob = button("Take out the name Bob");
const confirm = button("Take out the name").pipe(inQuestion);
const cancel = button("Cancel").pipe(inQuestion);
const nameOfAda = Locator.text(/\bAda\b/u);

const removalOf = (name: string) =>
  Locator.make(`the removal of ${name}`, (root) =>
    Arr.filter(Locator.all(root, role("listitem")), (entry) =>
      Str.includes(`removed ${name} from`)(Locator.textOf(entry))
    )
  );

const takeOutSlowly = Effect.fnUntraced(function* (during: Mood, after: Mood) {
  const mood = yield* ServerMood;
  const app = yield* openApp;

  yield* app.click(takeOut);

  yield* Ref.set(mood, during);

  yield* app.click(confirm);

  yield* Ref.set(mood, after);

  return app;
});

const answer = TestClock.adjust("10 seconds");

layer(removals, { buildPerTest: true })("the name of a removed user", (it) => {
  it.effect("goes from every entry after a question", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(takeOut);

      yield* app.click(confirm);

      yield* app.expect(nameOfAda).toBeAbsent();

      yield* app
        .expect(Locator.text("A removed person changed their own name."))
        .toExist();

      yield* app.expect(takeOutBob).toExist();

      yield* app.click(button("Show 1 new change"));

      yield* app
        .expect(Locator.text(/took the name of a removed person out of/u))
        .toExist();
    })
  );

  it.effect("stays away if the log does not load again", () =>
    Effect.gen(function* () {
      const app = yield* takeOutSlowly("late", "gone");

      yield* app.expect(nameOfAda).toExist();

      yield* answer;

      yield* app.expect(nameOfAda).toBeAbsent();

      const router = yield* Router.Router;

      yield* router.navigate("/audit-log?about=flag");

      yield* app.expect(takeOutBob).toBeAbsent();

      yield* router.navigate("/audit-log");

      yield* app.expect(takeOutBob).toExist();

      yield* app.expect(nameOfAda).toBeAbsent();
    })
  );

  it.effect("stays if the server does not answer, and the tab says so", () =>
    Effect.gen(function* () {
      const app = yield* takeOutSlowly("fading", "well");

      yield* app.click(cancel);

      yield* answer;

      yield* app
        .expect(Locator.text(/^Louver did not confirm one of your changes/u))
        .toExist();

      yield* app.expect(takeOut).toExist();
    })
  );

  it.effect(
    "stays if the server does not answer, and the question says so",
    () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;

        yield* app.click(takeOut);

        yield* Ref.set(mood, "gone");

        yield* app.click(confirm);

        yield* app.expect(problem).toHaveText(/did not answer/u);

        yield* Ref.set(mood, "late");

        yield* app.click(confirm);

        yield* app.expect(problem).toHaveText("");

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(takeOut).toBeAbsent();
      })
  );
});

const removalOfAda = entryOf(1, cases["user.removed"].make(ada));

layer(pageOfLog([removalOfAda], `?entry=${removalOfAda.id}`))(
  "a link to the removal of a user",
  (it) => {
    it.effect("shows the entry, and the name goes from there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(removalOf("Ada")).toExist();

        yield* app.click(takeOut);

        yield* app.click(confirm);

        yield* app.expect(removalOf("a person")).toExist();
      })
    );
  }
);

const inBothLogs = pageOfLog([
  entryOf(
    1,
    cases["project.renamed"].make({ key: kiosk.key, projectId: kiosk.id }),
    byAda
  ),
  entryOf(2, cases["user.removed"].make(ada)),
]);

layer(inBothLogs)("a name that the log of a project loaded before", (it) => {
  it.effect("stays away there too, also if it does not load again", () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;
      const router = yield* Router.Router;
      const app = yield* openApp;

      yield* goToAuditLog(kiosk);

      yield* app.expect(Locator.text(/^Ada \(removed\) renamed/u)).toExist();

      yield* router.navigate("/audit-log");

      yield* app.click(takeOut);

      yield* Ref.set(mood, "late");

      yield* app.click(confirm);

      yield* Ref.set(mood, "gone");

      yield* answer;

      yield* goToAuditLog(kiosk);

      yield* app.expect(Locator.text(/^A removed person renamed/u)).toExist();
    })
  );
});
