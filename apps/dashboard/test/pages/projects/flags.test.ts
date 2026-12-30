import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess } from "../../setup/away.ts";
import { browserAt, goToAuditLog, openApp } from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import type { Mood } from "../../setup/louver/server-mood.ts";
import { withNewCheckout } from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const flags = Arr.makeBy(120, (index) =>
  flagOf(index + 1, { tags: [`Tag ${index % 12}`] })
);

const tagSearch = label("Search Tag");
const lastDrawn = role("link", { name: "Flag 100" });
const retry = role("button", { name: "Try again" });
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

  yield* app.click(
    role("button", { name: "Tag" }).pipe(
      Locator.inside(role("group", { name: "Filter" }))
    )
  );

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

const isAsBefore = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.expect(lastDrawn).toExist();

  yield* app.expect(tagSearch).toHaveValue("tag 1");
});

layer(browserAt("/projects/kiosk/flags", { flags, isSignedIn: true }), {
  buildPerTest: true,
})("the list of flags that a person comes back to much later", (it) => {
  it.effect("is as before after they left again while it loaded", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* leaveAndReturn(app, "late");

      yield* app.expect(lastDrawn).toBeAbsent();

      yield* router.forward;

      yield* app.expect(auditLog).toExist();

      yield* router.back;

      yield* TestClock.adjust("1 minute");

      yield* isAsBefore(app);
    })
  );

  it.effect("is as before after it loaded only at the third attempt", () =>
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

      yield* isAsBefore(app);
    })
  );

  it.effect("ends the way back when it does not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* leaveAndReturn(app, "flagless");

      yield* app.expect(retry).toExist();

      const url = yield* settledUrl;

      expect(url).toStrictEqual(Option.some("/projects/kiosk/flags"));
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

layer(browserAt("/projects/kiosk/flags", withNewCheckout))(
  "the list of flags whose project the server refuses",
  (it) => {
    it.effect("shows an error instead of them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;
        const flag = role("link", { name: "New checkout" });

        yield* app.expect(flag).toExist();

        yield* loseAccess;

        yield* app.expect(flag).toBeAbsent();

        yield* app
          .expect(role("heading", { name: "This page cannot load" }))
          .toExist();

        yield* app.expect(role("heading", { name: "Flags" })).toBeAbsent();

        yield* Ref.set(server, "well");

        yield* app.click(retry);

        yield* TestClock.adjust("1 second");

        yield* app.expect(flag).toExist();
      })
    );
  }
);
