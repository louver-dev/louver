import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { returnLater } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { lena, tom } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const gone = { userId: tom.id, userName: tom.name };
const option = (name: string) => role("checkbox", { name });

const filtered = Layer.suspend(() =>
  browserAt(`/audit-log?person=${tom.id}`, {
    isSignedIn: true,
    log: logOf([
      entryOf(1, AuditEventSchema.cases["user.removed"].make(gone), {
        actorId: tom.id,
      }),
    ]),
  })
);

layer(filtered, { buildPerTest: true })(
  "the name of a user whom somebody else removed",
  (it) => {
    it.effect("goes from the filter too", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;
        const filter = button(`Person, ${tom.name}`);

        yield* app.click(filter);

        yield* app.click(filter);

        yield* asSomebodyElse((louver) =>
          louver["users.remove"]({ userId: tom.id })
        );

        yield* app.click(button(`Take out the name ${tom.name}`));

        yield* Ref.set(mood, "late");

        yield* app.click(
          button("Take out the name").pipe(Locator.inside(role("alertdialog")))
        );

        yield* Ref.set(mood, "gone");

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(filter).toBeAbsent();

        yield* app.expect(button("Person, Removed person")).toExist();
      })
    );

    it.effect("goes from the filter if somebody else takes it out", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;
        const filter = button(`Person, ${tom.name}`);

        yield* app.click(filter);

        yield* app.click(filter);

        yield* asSomebodyElse((louver) =>
          louver["users.removeWithName"]({ userId: tom.id })
        );

        yield* Ref.set(mood, "searchless");

        yield* TestClock.adjust("2 minutes");

        yield* comeBack;

        yield* app.expect(button("Person, Removed person")).toExist();

        yield* Ref.set(mood, "late");

        yield* returnLater;

        yield* app.expect(filter).toBeAbsent();
      })
    );

    it.effect("stays away from the filter after the person takes it back", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;
        const app = yield* openApp;

        yield* app.click(button(`Person, ${tom.name}`));

        yield* app.click(option(lena.name));

        yield* asSomebodyElse((louver) =>
          louver["users.removeWithName"]({ userId: tom.id })
        );

        yield* Ref.set(mood, "searchless");

        yield* TestClock.adjust("2 minutes");

        yield* comeBack;

        yield* app.click(option("Removed person"));

        yield* app.expect(button(`Person, ${lena.name}`)).toExist();

        yield* app.expect(option(tom.name)).toBeAbsent();
      })
    );

    it.effect("stays away from the filter if an older answer has it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const nobody = option("Removed person");

        yield* app.click(button(`Person, ${tom.name}`));

        yield* asSomebodyElse((louver) =>
          louver["users.removeWithName"]({ userId: tom.id })
        );

        yield* app.click(option(lena.name));

        yield* app.expect(nobody).toExist();

        yield* app.click(option(lena.name));

        yield* app.expect(button("Person, Removed person")).toExist();

        yield* app.expect(nobody).toExist();
      })
    );

    it.effect.each([
      { after: "2 minutes", mood: "searchless", reason: "fails" },
      { after: "20 seconds", mood: "well", reason: "is still fresh" },
    ] as const)(
      "goes from the filter while the search for it $reason",
      ({ after, mood }) =>
        Effect.gen(function* () {
          const serverMood = yield* ServerMood;
          const app = yield* openApp;
          const search = label("Search Person");

          yield* TestClock.adjust("45 seconds");

          yield* app.click(button(`Person, ${tom.name}`));

          yield* app.type(search, "tom");

          yield* app.expect(option(tom.name)).toExist();

          yield* asSomebodyElse((louver) =>
            louver["users.removeWithName"]({ userId: tom.id })
          );

          yield* Ref.set(serverMood, mood);

          yield* TestClock.adjust(after);

          yield* comeBack;

          yield* app.expect(button("Person, Removed person")).toExist();

          yield* app.expect(option(tom.name)).toBeAbsent();

          yield* app.click(option("Removed person"));

          yield* app.expect(button("Person")).toExist();

          yield* app.expect(option(tom.name)).toBeAbsent();
        })
    );
  }
);
