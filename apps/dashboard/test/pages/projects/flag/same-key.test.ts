import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const heading = (name: string) => role("heading", { name });
const connectionLost = Locator.text("Connection lost.", { exact: false });

const replaceNewCheckout = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const mood = yield* ServerMood;
  const router = yield* Router.Router;

  yield* leaveFor(flagPage);

  yield* app.expect(heading("New checkout")).toExist();

  yield* router.back;

  yield* Ref.set(mood, "deaf");

  yield* TestClock.adjust("20 seconds");

  yield* deleteNewCheckout;

  yield* Ref.set(mood, "late");

  yield* app.click(button("New flag"));

  yield* app.type(label("Name"), "Flag 1");

  yield* app.submit(label("Name"));
});

layer(browserAt("/projects/kiosk/flags", withNewCheckout), {
  buildPerTest: true,
})("a new flag with the key of a deleted one", (it) => {
  it.effect("never shows the deleted one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* replaceNewCheckout(app);

      yield* TestClock.adjust("15 seconds");

      yield* app.expect(button("Delete")).toBeAbsent();

      yield* app.expect(heading("New checkout")).toBeAbsent();

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(heading("Flag 1")).toExist();
    })
  );

  it.effect("does not show the deleted one after a failure either", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* replaceNewCheckout(app);

      yield* Ref.set(mood, "gone");

      yield* TestClock.adjust("12 seconds");

      yield* app.expect(button("Try again")).toExist();

      yield* app.expect(connectionLost).toBeAbsent();

      yield* app.expect(button("Delete")).toBeAbsent();

      yield* Ref.set(mood, "deaf");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(heading("Flag 1")).toExist();
    })
  );
});
