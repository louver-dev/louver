import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import type { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

import { comeBack } from "./browser.ts";
import type { openApp } from "./browser.ts";
import { bakery } from "./kiosk.ts";
import { asSomebodyElse } from "./segment-config.ts";

const tenMinutes = TestClock.adjust("10 minutes");

/** Opens another page, and waits until it is there. */
export const leaveFor = (address: string) =>
  Effect.flatMap(Router.Router, (router) => router.navigate(address)).pipe(
    Effect.andThen(TestHost.settle)
  );

const goToProfile = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const router = yield* Router.Router;

  yield* router.push(AppRoute.Profile());

  yield* app.expect(HtmlLocator.role("heading", { name: "Profile" })).toExist();
});

/** Opens the profile like a link, and presses Back in the browser. */
export const visitProfile = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const router = yield* Router.Router;

  yield* goToProfile(app);

  yield* router.back;
});

/** Presses each button while the server is late, leaves the page, and comes back a minute later. */
export const leaveWhileSaving = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  presses: readonly string[]
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* Effect.forEach(presses, (name) => app.click(button(name)), {
    concurrency: 1,
  });

  yield* visitProfile(app);

  yield* Ref.set(mood, "well");

  yield* TestClock.adjust("1 minute");
});

/** Takes the access to the project away from an open page. A minute later the page connects again and loads what is old, and the calls that ask for no project get lost. */
export const loseAccess = Effect.gen(function* () {
  const server = yield* ServerMood;

  yield* Ref.set(server, "closed");

  yield* TestClock.adjust("1 minute");

  yield* comeBack;
});

/** Lets the server feel well again, and asks it once more for what did not load. */
export const retryWhenWell = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  const server = yield* ServerMood;

  yield* Ref.set(server, "well");

  yield* app.click(button("Try again"));
});

/** Returns to a tab that was hidden for ten minutes. */
export const returnLater = Effect.andThen(tenMinutes, comeBack);

/** Makes a change in another tab, and returns to this one ten minutes later. */
export const changeElsewhere = <A, E>(
  change: (louver: LouverClient["Service"]) => Effect.Effect<A, E>
) => Effect.andThen(asSomebodyElse(change), returnLater);

/** Goes from a page of Kiosk to the flags of the bakery and to the profile, ten minutes each, and back to the page. By then the tab has forgotten the flags of Kiosk, and the server feels like `mood`. It needs both projects. */
export const returnMuchLater = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  mood: Mood
) {
  const server = yield* ServerMood;
  const router = yield* Router.Router;

  yield* router.push(
    AppRoute.Flags({ params: { projectKey: bakery.key }, search: {} })
  );

  yield* app.expect(button("Project Bakery")).toExist();

  yield* tenMinutes;

  yield* goToProfile(app);

  yield* tenMinutes;

  yield* Ref.set(server, mood);

  yield* router.back;

  yield* app.expect(button("Project Bakery")).toExist();

  yield* router.back;

  yield* app.expect(button("Project Kiosk")).toExist();
});
