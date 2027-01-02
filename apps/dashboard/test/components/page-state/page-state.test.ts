import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import {
  browserAt,
  goToAuditLog,
  goToSignIn,
  openApp,
} from "#test/setup/browser.ts";
import { SwitchedSection, switchTo } from "#test/setup/component-stories.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { heading } from "#test/setup/pages/by-name.ts";

const problem = heading("This page cannot load");
const flags = heading("Flags");
const retry = HtmlLocator.role("button", { name: "Try again" });

const message = HtmlLocator.role("status").pipe(
  Locator.inside(HtmlLocator.role("main"))
);

const late = Locator.text("This takes longer than usual.");

const busy = Locator.attr("aria-busy", "true");

const signedIn = browserAt("/projects/kiosk/flags", { isSignedIn: true });

const openWith = Effect.fnUntraced(function* (mood: Mood) {
  const server = yield* ServerMood;

  yield* Ref.set(server, mood);

  return { app: yield* openApp, server };
});

const retryWithAnswer = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const server = yield* ServerMood;

  yield* app
    .expect(message)
    .toHaveText("Louver does not answer. Check your connection.");

  yield* Ref.set(server, "well");

  yield* app.click(retry);

  yield* app.expect(flags).toExist();
});

layer(signedIn, { buildPerTest: true })("PageState", (it) => {
  it.effect("shows the page after a retry that works", () =>
    Effect.gen(function* () {
      const { app } = yield* openWith("gone");

      yield* retryWithAnswer(app);

      yield* app.expect(problem).toBeAbsent();
    })
  );

  it.effect("offers a retry when the server never answers", () =>
    Effect.gen(function* () {
      const { app } = yield* openWith("silent");

      yield* app.expect(retry).toBeAbsent();

      yield* TestClock.adjust("31 seconds");

      yield* retryWithAnswer(app);
    })
  );

  it.effect("says when the last retry was, after it failed too", () =>
    Effect.gen(function* () {
      const { app } = yield* openWith("broken");

      yield* app
        .expect(message)
        .toHaveText("An error happened on the server. It is not your fault.");

      yield* app.click(retry);

      yield* app.expect(retry).toHaveAttribute("aria-disabled", "true");

      yield* TestClock.adjust("1 second");

      yield* app
        .expect(message)
        .toHaveText(/^The attempt at .+ did not work either\.$/u);

      yield* app.expect(retry).toHaveAttribute("aria-disabled", false);
    })
  );

  it.effect.each([
    ["the list", "flagless"],
    ["a proxy in front of it", "down"],
  ] as const)("says that the server has an error with %s", ([, mood]) =>
    Effect.gen(function* () {
      const { app } = yield* openWith(mood);

      yield* app
        .expect(message)
        .toHaveText("An error happened on the server. It is not your fault.");
    })
  );

  it.effect("lets the user leave during a retry", () =>
    Effect.gen(function* () {
      const { app, server } = yield* openWith("gone");

      yield* Ref.set(server, "late");

      yield* app.click(retry);

      yield* goToSignIn;

      yield* TestHost.settle;

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(heading("Sign in")).toExist();

      yield* app.expect(problem).toBeAbsent();
    })
  );

  it.effect("does not hold up a link, so a person can scroll meanwhile", () =>
    Effect.gen(function* () {
      const { server } = yield* openWith("well");
      const router = yield* Router.Router;

      yield* Ref.set(server, "silent");

      yield* goToAuditLog(kiosk);

      yield* TestHost.settle;

      const url = yield* router.settled.pipe(
        Stream.map(({ location }) => location.url),
        Stream.filter(Str.includes("audit-log")),
        Stream.runHead
      );

      expect(Option.isSome(url)).toBe(true);
    })
  );

  it.effect("says after a while that the data is late", () =>
    Effect.gen(function* () {
      const { app } = yield* openWith("late");

      yield* app.expect(message).toHaveText("");

      yield* TestClock.adjust("1 second");

      yield* app.expect(message).toHaveText("Loading");

      yield* TestClock.adjust("7 seconds");

      yield* app.expect(late).toExist();

      yield* TestClock.adjust("4 seconds");

      yield* app.expect(late).toExist();

      yield* TestClock.adjust("18 seconds");

      yield* app.expect(flags).toExist();

      yield* app.expect(late).toBeAbsent();

      yield* app.expect(busy).toBeAbsent();
    })
  );
});

layer(signedIn, { buildPerTest: true })(
  "a section that loads more than once",
  (it) => {
    it.effect(
      "takes the focus only for the retry that the person asked for",
      () =>
        Effect.gen(function* () {
          const app = yield* HtmlPlay.make(SwitchedSection, {});

          yield* app.click(retry);

          yield* TestClock.adjust("1 second");

          yield* app.click(switchTo("ready"));

          yield* app.expect(retry).toBeAbsent();

          for (const status of ["loading", "connection", "loading"] as const) {
            yield* app.click(switchTo(status));
          }

          yield* app.click(switchTo("ready"));

          yield* app.expect(retry).toBeAbsent();

          yield* app.expect(switchTo("ready")).toBeFocused();
        })
    );
  }
);
