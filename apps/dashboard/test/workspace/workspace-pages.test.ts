import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { bakery } from "#test/setup/kiosk.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const bakeryFlags = "/projects/bakery/flags";
const missingPage = heading("This page does not exist");

const feel = (mood: Mood) =>
  Effect.flatMap(ServerMood, (server) => Ref.set(server, mood));

const questions = ServerCalls.pipe(
  Effect.flatMap(Ref.get),
  Effect.map(Arr.countBy(Str.startsWith("projects.")))
);

const goBack = Router.Router.pipe(
  Effect.flatMap((router) => router.back),
  Effect.andThen(TestHost.settle)
);

const createBakery = asSomebodyElse((louver) =>
  louver["projects.create"]({
    key: bakery.key,
    name: bakery.name,
  })
);

layer(browserAt("/audit-log", { isSignedIn: true }), { buildPerTest: true })(
  "a project that somebody else just created",
  (it) => {
    it.effect("opens as soon as the server has answered", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createBakery;

        yield* feel("late");

        yield* leaveFor(bakeryFlags);

        yield* app.expect(missingPage).toBeAbsent();

        yield* TestClock.adjust("1 minute");

        yield* app.expect(button("Project Bakery")).toExist();

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("opens after another try when the server was gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createBakery;

        yield* feel("gone");

        yield* leaveFor(bakeryFlags);

        yield* app.expect(missingPage).toBeAbsent();

        yield* feel("well");

        yield* app.click(button("Try again"));

        yield* app.expect(button("Project Bakery")).toExist();
      })
    );
  }
);

layer(browserAt("/profile", { isSignedIn: true }), { buildPerTest: true })(
  "the address of another page",
  (it) => {
    it.effect("asks for no projects if the tab knows the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const before = yield* questions;

        yield* leaveFor("/projects/kiosk/flags");

        yield* app.expect(button("Project Kiosk")).toExist();

        const after = yield* questions;

        expect(after).toBe(before);
      })
    );

    it.effect("asks once for an unknown project, and then it is missing", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const before = yield* questions;

        yield* leaveFor(bakeryFlags);

        yield* app.expect(missingPage).toExist();

        yield* TestClock.adjust("10 seconds");

        yield* comeBack;

        const after = yield* questions;

        expect(after - before).toBe(1);
      })
    );
  }
);

layer(browserAt(bakeryFlags, { isSignedIn: true }))(
  "a browser that starts at a project that does not exist",
  (it) => {
    it.effect("asks for the projects only once", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(missingPage).toExist();

        const asked = yield* questions;

        expect(asked).toBe(1);
      })
    );
  }
);

layer(browserAt("/profile", { isSignedIn: true }), { buildPerTest: true })(
  "a person who leaves the address of an unknown project before the answer",
  (it) => {
    it.effect("learns on the way back that it is missing", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* feel("late");

        yield* leaveFor(bakeryFlags);

        yield* leaveFor("/nowhere");

        yield* TestClock.adjust("11 seconds");

        yield* feel("well");

        yield* goBack;

        yield* app.expect(missingPage).toExist();
      })
    );

    it.effect("waits for the answer after a fast way back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* feel("late");

        yield* leaveFor(bakeryFlags);

        yield* leaveFor("/nowhere");

        yield* feel("well");

        yield* goBack;

        yield* app.expect(HtmlLocator.role("navigation")).toExist();

        yield* app.expect(missingPage).toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(missingPage).toExist();
      })
    );
  }
);
