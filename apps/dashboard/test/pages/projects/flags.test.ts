import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { KeepRoom } from "#dashboard/projects/components/keep-room.ts";
import {
  browserAt,
  comeBack,
  goToAuditLog,
  openApp,
} from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const flags = Arr.makeBy(120, (index) =>
  flagOf(index + 1, { tags: [`Tag ${index % 12}`] })
);

const flagsUrl = "/projects/kiosk/flags";

const search = role("searchbox", { name: "Search flags" });
const tagSearch = label("Search Tag");

const tagFilter = role("button", { name: "Tag" }).pipe(
  Locator.inside(role("group", { name: "Filter" }))
);

const lastDrawn = role("link", { name: "Flag 100" });
const retry = role("button", { name: "Try again" });
const connectionLost = Locator.text("Connection lost.", { exact: false });
const auditLog = role("heading", { name: "Audit log" });

const leaveAndReturn = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  mood: Mood
) {
  const router = yield* Router.Router;
  const server = yield* ServerMood;

  yield* app.expect(lastDrawn).toBeAbsent();

  yield* app.click(role("button", { name: "Show more flags" }));

  yield* app.expect(lastDrawn).toExist();

  yield* app.click(tagFilter);

  yield* app.type(tagSearch, "tag 1");

  yield* goToAuditLog(kiosk);

  yield* app.expect(auditLog).toExist();

  yield* TestClock.adjust("10 minutes");

  yield* Ref.set(server, mood);

  yield* router.back;
});

const settledUrl = Router.Router.pipe(
  Effect.flatMap(({ settled }) => Stream.runHead(settled)),
  Effect.map(Option.map(({ location }) => location.url))
);

const hasItsRows = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.expect(lastDrawn).toExist();

  yield* app.expect(tagFilter).toHaveAttribute("aria-expanded", "false");
});

layer(browserAt(flagsUrl, { flags, isSignedIn: true }), {
  buildPerTest: true,
})("the list of flags that a person comes back to much later", (it) => {
  it.effect(
    "has its rows, and no open filter, after they left again while it loaded",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* leaveAndReturn(app, "late");

        yield* app.expect(lastDrawn).toBeAbsent();

        yield* router.forward;

        yield* app.expect(auditLog).toExist();

        yield* router.back;

        yield* TestClock.adjust("1 minute");

        yield* hasItsRows(app);
      })
  );

  it.effect("ends the way back only when it is there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* leaveAndReturn(app, "late");

      const settling = yield* Router.Router.pipe(
        Effect.flatMap(({ settled }) =>
          settled.pipe(
            Stream.filter(({ location }) => location.url === flagsUrl),
            Stream.runHead
          )
        ),
        Effect.forkChild
      );

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(lastDrawn).toBeAbsent();

      expect(settling.pollUnsafe()).toBeUndefined();

      yield* TestClock.adjust("1 minute");

      yield* app.mounted(KeepRoom, true);

      yield* Fiber.join(settling);

      yield* app.expect(lastDrawn).toExist();
    })
  );

  it.effect(
    "has its rows, and no open filter, after it loaded only at the third attempt",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* leaveAndReturn(app, "flagless");

        yield* app.click(retry);

        yield* TestClock.adjust("1 second");

        yield* app.expect(retry).toHaveAttribute("aria-disabled", false);

        yield* Ref.set(server, "well");

        yield* app.click(retry);

        yield* TestClock.adjust("1 second");

        yield* hasItsRows(app);
      })
  );

  it.effect("still has the first flags after more of them did not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;
      const server = yield* ServerMood;

      yield* Ref.set(server, "flagless");

      yield* app.click(role("button", { name: "Show more flags" }));

      yield* app.expect(connectionLost).toExist();

      yield* goToAuditLog(kiosk);

      yield* app.expect(auditLog).toExist();

      yield* router.back;

      yield* app.expect(role("link", { name: "Flag 50" })).toExist();
    })
  );

  it.effect("has as many flags as before once its search is empty", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(role("button", { name: "Show more flags" }));

      yield* app.expect(lastDrawn).toExist();

      yield* app.type(search, "Flag 7");

      yield* app.expect(lastDrawn).toBeAbsent();

      yield* goToAuditLog(kiosk);

      yield* app.expect(auditLog).toExist();

      yield* router.back;

      yield* app.type(search, "");

      yield* app.expect(lastDrawn).toExist();
    })
  );

  it.effect("ends the way back when it does not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* leaveAndReturn(app, "flagless");

      yield* app.expect(retry).toExist();

      const url = yield* settledUrl;

      expect(url).toStrictEqual(Option.some(flagsUrl));
    })
  );

  it.effect("offers a new attempt after they left during the last one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* leaveAndReturn(app, "flagless");

      yield* app.click(retry);

      yield* TestClock.adjust("300 millis");

      yield* router.forward;

      yield* app.expect(auditLog).toExist();

      yield* TestClock.adjust("10 minutes");

      yield* router.back;

      yield* TestClock.adjust("5 minutes");

      yield* app.expect(retry).toHaveAttribute("aria-disabled", false);
    })
  );
});

const manyTags = Arr.join(
  Arr.makeBy(300, (index) => `tag=Tag+${index + 11}`),
  "&"
);

const showsFirstTag = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.expect(role("link", { name: "Flag 12" })).toExist();

  yield* app.expect(role("link", { name: "Flag 11" })).toBeAbsent();
});

layer(
  browserAt(`${flagsUrl}?tag=Tag+11&tag=Tag+11`, { flags, isSignedIn: true })
)("a link to the flags that has a tag twice", (it) => {
  it.effect("shows the flags with that tag", () => showsFirstTag);
});

layer(browserAt(`${flagsUrl}?${manyTags}`, { flags, isSignedIn: true }))(
  "a link to the flags with more tags than the server takes",
  (it) => {
    it.effect("shows the flags with the first ones", () => showsFirstTag);
  }
);

const pagesIn = (calls: readonly string[]) =>
  Arr.countBy(calls, (call) => call === "flags.page");

layer(browserAt(`${flagsUrl}?query=12`, { flags, isSignedIn: true }))(
  "a search in the flags that a change of another flag leaves as it is",
  (it) => {
    it.effect("does not load again when the person comes back to it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;
        const router = yield* Router.Router;
        const flag = role("link", { name: "Flag 120" });

        yield* app.expect(flag).toExist();

        yield* describeNewCheckout("The checkout of 2027");

        yield* app.expect(flag).toExist();

        const before = yield* Ref.get(calls);

        yield* goToAuditLog(kiosk);

        yield* app.expect(auditLog).toExist();

        yield* router.back;

        yield* app.expect(flag).toExist();

        yield* TestClock.adjust("5 seconds");

        const after = yield* Ref.get(calls);

        expect([pagesIn(before), pagesIn(after)]).toStrictEqual([2, 2]);
      })
    );
  }
);

const lostList = role("heading", { name: "This page cannot load" });

layer(browserAt(flagsUrl, withNewCheckout), { buildPerTest: true })(
  "the list of flags whose project the server refuses",
  (it) => {
    const flag = role("link", { name: "New checkout" });

    const openRefused = Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* app.expect(flag).toExist();

      yield* TestClock.adjust("50 seconds");

      yield* app.type(role("searchbox", { name: "Search flags" }), "new");

      yield* TestClock.adjust("1 second");

      yield* Ref.set(server, "closed");

      yield* TestClock.adjust("55 seconds");

      yield* app.expect(flag).toBeAbsent();

      yield* app.expect(lostList).toExist();

      return app;
    });

    it.effect("shows an error instead of them", () =>
      Effect.gen(function* () {
        const app = yield* openRefused;
        const server = yield* ServerMood;

        yield* app.expect(role("heading", { name: "Flags" })).toBeAbsent();

        yield* Ref.set(server, "well");

        yield* app.click(retry);

        yield* TestClock.adjust("1 second");

        yield* app.expect(flag).toExist();
      })
    );

    it.effect("keeps the error when only the live connection refuses it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(flag).toExist();

        yield* Ref.set(server, "barred");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(lostList).toExist();

        yield* app.expect(flag).toBeAbsent();
      })
    );

    it.effect("does not show them again when the person comes back", () =>
      Effect.gen(function* () {
        const app = yield* openRefused;
        const server = yield* ServerMood;

        yield* Ref.set(server, "gone");

        yield* comeBack;

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("1 minute");

        yield* app.expect(flag).toBeAbsent();
      })
    );

    it.effect("waits for a new answer after another try", () =>
      Effect.gen(function* () {
        const app = yield* openRefused;
        const server = yield* ServerMood;

        yield* Ref.set(server, "late");

        yield* app.click(retry);

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(flag).toBeAbsent();

        yield* TestClock.adjust("20 seconds");

        yield* app.expect(flag).toExist();
      })
    );
  }
);
