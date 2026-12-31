import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const { role } = HtmlLocator;
const search = role("combobox", { name: "Go to a flag" });

const names = ["Apple Pay", "New checkout", "Old checkout"];

const flags = Arr.map(names, (name, index) =>
  flagOf(index + 1, { name: NameSchema.make(name) })
);

const auditLog = browserAt("/projects/kiosk/audit-log", {
  flags,
  isSignedIn: true,
});

const expectUrl = (url: string) =>
  Effect.map(Router.Router, (router) => {
    expect(router.location().url).toBe(url);
  });

const option = (name: string) =>
  role("option", { name: new RegExp(name, "u") });

const openSearch = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(search);

  yield* app.expect(option("Apple Pay")).toExist();

  return app;
});

layer(auditLog, { buildPerTest: true })(
  "the search beside a page while the server is late",
  (it) => {
    it.effect("waits with Enter for the results of the typed text", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.type(search, "old");

        yield* app.keydown(search, "Enter");

        yield* expectUrl("/projects/kiosk/audit-log");

        yield* TestClock.adjust("10 seconds");

        yield* expectUrl("/projects/kiosk/flags/flag-3");
      })
    );

    it.effect("stays when a person goes on typing after Enter", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.type(search, "old");

        yield* app.keydown(search, "Enter");

        yield* app.type(search, "check");

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(option("Apple Pay")).toBeAbsent();

        yield* app.expect(option("New checkout")).toExist();

        yield* expectUrl("/projects/kiosk/audit-log");
      })
    );

    it.effect("opens an older result that a person presses", () =>
      Effect.gen(function* () {
        const app = yield* openSearch;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.type(search, "old");

        yield* app.click(option("Apple Pay"));

        yield* expectUrl("/projects/kiosk/flags/flag-1");
      })
    );
  }
);
