import { describe, expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  replaceNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { deleteBeta, replaceBeta } from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const link = (name: string) => role("link", { name });
const heading = (name: string) => role("heading", { name });
const connectionLost = Locator.text("Connection lost.", { exact: false });

const kinds = [
  {
    call: "flags.byKey",
    create: "New flag",
    deletion: deleteNewCheckout,
    known: "New checkout",
    list: "/projects/kiosk/flags",
    missing: "This flag does not exist",
    next: "Flag 1",
    page: "/projects/kiosk/flags/flag-1",
    replacement: { name: "Night checkout", run: replaceNewCheckout },
    type: "flag",
  },
  {
    call: "segments.byKey",
    create: "New segment",
    deletion: deleteBeta,
    known: "Beta testers",
    list: "/projects/kiosk/segments",
    missing: "This segment does not exist",
    next: "Beta",
    page: "/projects/kiosk/segments/beta",
    replacement: { name: "Night owls", run: replaceBeta },
    type: "segment",
  },
];

const createNext = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  { create, next }: (typeof kinds)[number]
) {
  yield* app.click(button(create));

  yield* app.type(label("Name"), next);

  yield* app.submit(label("Name"));
});

const replaceKnown = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  kind: (typeof kinds)[number]
) {
  const mood = yield* ServerMood;
  const router = yield* Router.Router;

  yield* leaveFor(kind.page);

  yield* app.expect(heading(kind.known)).toExist();

  yield* router.back;

  yield* Ref.set(mood, "deaf");

  yield* TestClock.adjust("20 seconds");

  yield* kind.deletion;

  yield* Ref.set(mood, "late");

  yield* createNext(app, kind);
});

describe.each(kinds)("the page of a $type", (kind) => {
  const { call, deletion, known, list, missing, next, page, replacement } =
    kind;

  layer(browserAt(list, withNewCheckout), { buildPerTest: true })(
    "from the list",
    (it) => {
      it.effect("opens while the live connection is lost", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* Ref.set(mood, "deaf");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(connectionLost).toExist();

          yield* leaveFor(page);

          yield* app.expect(heading(known)).toExist();
        })
      );

      it.effect("loads while the pointer is on its link", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const calls = yield* ServerCalls;
          const router = yield* Router.Router;

          yield* app.expect(link(known)).toExist();

          yield* Ref.set(calls, []);

          yield* router.intent(page);

          yield* TestHost.settle;

          const asked = yield* Ref.get(calls);

          expect(asked).toContain(call);
        })
      );

      it.effect("opens for a new one while the live connection is lost", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* Ref.set(mood, "deaf");

          yield* TestClock.adjust("1 minute");

          yield* createNext(app, { ...kind, next: "Staff" });

          yield* app.expect(heading("Staff")).toExist();
        })
      );

      it.effect("opens by itself once the server answers again", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* Ref.set(mood, "gone");

          yield* leaveFor(page);

          yield* app.expect(button("Try again")).toExist();

          yield* Ref.set(mood, "deaf");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(heading(known)).toExist();
        })
      );

      it.effect("loads an environment by itself after a failure", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* leaveFor(page);

          yield* Ref.set(mood, "gone");

          yield* leaveFor(`${page}?env=staging`);

          yield* app.expect(heading(known)).toExist();

          yield* app.expect(button("Try again")).toExist();

          yield* Ref.set(mood, "deaf");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(button("Try again")).toBeAbsent();

          yield* app.expect(button("Add rule")).toExist();
        })
      );

      it.effect("leaves the live connection alone while it asks again", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const calls = yield* ServerCalls;
          const mood = yield* ServerMood;

          yield* leaveFor(page);

          yield* Ref.set(mood, "gone");

          yield* leaveFor(`${page}?env=staging`);

          yield* app.expect(button("Try again")).toExist();

          yield* Ref.set(calls, []);

          yield* TestClock.adjust("1 minute");

          const asked = yield* Ref.get(calls);

          const connected = Arr.filter(asked, (one) => one === "live.watch");

          expect(connected.length).toBeLessThan(8);
        })
      );

      it.effect("is called missing only after the open question", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* leaveFor(page);

          yield* app.click(button("Delete"));

          yield* deletion;

          yield* app.expect(heading(known)).toBeAbsent();

          yield* app.expect(heading(missing)).toBeAbsent();

          yield* app.click(button("Cancel"));

          yield* app.expect(heading(missing)).toExist();
        })
      );

      it.effect("never shows another one than the list", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;
          const router = yield* Router.Router;

          yield* leaveFor(page);

          yield* app.expect(heading(known)).toExist();

          yield* router.back;

          yield* replacement.run;

          yield* app.expect(link(replacement.name)).toExist();

          yield* Ref.set(mood, "gone");

          yield* leaveFor(page);

          yield* app.expect(button("Try again")).toExist();

          yield* app.expect(heading(known)).toBeAbsent();

          yield* Ref.set(mood, "well");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(heading(replacement.name)).toExist();
        })
      );

      it.effect("opens again without the server", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;
          const router = yield* Router.Router;

          yield* leaveFor(page);

          yield* app.expect(heading(known)).toExist();

          yield* router.back;

          yield* app.expect(link(known)).toExist();

          yield* Ref.set(mood, "gone");

          yield* leaveFor(page);

          yield* app.expect(heading(known)).toExist();
        })
      );

      it.effect("stays the newer one also if nothing was ever live", () =>
        Effect.gen(function* () {
          const mood = yield* ServerMood;

          yield* Ref.set(mood, "deaf");

          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* replacement.run;

          yield* leaveFor(page);

          yield* app.expect(heading(replacement.name)).toExist();

          yield* Ref.set(mood, "gone");

          yield* router.back;

          yield* app.expect(link(known)).toExist();

          yield* leaveFor(page);

          yield* app.expect(heading(replacement.name)).toExist();
        })
      );

      it.effect("stays the one that is newer than the list", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;
          const router = yield* Router.Router;

          yield* leaveFor(page);

          yield* replacement.run;

          yield* app.expect(heading(replacement.name)).toExist();

          yield* Ref.set(mood, "gone");

          yield* router.back;

          yield* app.expect(link(known)).toExist();

          yield* leaveFor(page);

          yield* app.expect(heading(replacement.name)).toExist();
        })
      );

      it.effect("never shows the one that had its key before", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* replaceKnown(app, kind);

          yield* TestClock.adjust("15 seconds");

          yield* app.expect(button("Delete")).toBeAbsent();

          yield* app.expect(heading(known)).toBeAbsent();

          yield* TestClock.adjust("10 seconds");

          yield* app.expect(heading(next)).toExist();
        })
      );

      it.effect("does not show the one before after a failure either", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* replaceKnown(app, kind);

          yield* Ref.set(mood, "gone");

          yield* TestClock.adjust("12 seconds");

          yield* app.expect(button("Try again")).toExist();

          yield* app.expect(connectionLost).toBeAbsent();

          yield* app.expect(button("Delete")).toBeAbsent();

          yield* Ref.set(mood, "deaf");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(heading(next)).toExist();
        })
      );
    }
  );
});
