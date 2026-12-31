import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Router from "effect/ui/Router";

import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  besideAuditLog,
  openSearch,
  option,
  search,
} from "#test/setup/pages/flag-search.ts";

const expectUrl = (url: string) =>
  Effect.map(Router.Router, (router) => {
    expect(router.location().url).toBe(url);
  });

const typeWhileLate = Effect.gen(function* () {
  const app = yield* openSearch;
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* app.type(search, "old");

  return app;
});

layer(besideAuditLog, { buildPerTest: true })(
  "the search beside a page while the server is late",
  (it) => {
    it.effect("waits with Enter for the results of the typed text", () =>
      Effect.gen(function* () {
        const app = yield* typeWhileLate;

        yield* app.keydown(search, "Enter");

        yield* expectUrl("/projects/kiosk/audit-log");

        yield* TestClock.adjust("10 seconds");

        yield* expectUrl("/projects/kiosk/flags/flag-3");
      })
    );

    it.effect("stays when a person goes on typing after Enter", () =>
      Effect.gen(function* () {
        const app = yield* typeWhileLate;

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
        const app = yield* typeWhileLate;

        yield* app.click(option("Apple Pay"));

        yield* expectUrl("/projects/kiosk/flags/flag-1");
      })
    );
  }
);
