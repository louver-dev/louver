import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import type { LouverClient } from "../../src/api/services/louver-client.ts";
import { AppRoute } from "../../src/routes.ts";
import { comeBack } from "./browser.ts";
import type { openApp } from "./browser.ts";
import { ServerMood } from "./louver/server-mood.ts";
import { asSomebodyElse } from "./segment-config.ts";

const button = (name: string) => HtmlLocator.role("button", { name });

/** Presses each button while the server is late, leaves the page, and comes back a minute later. */
export const leaveWhileSaving = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  presses: readonly string[]
) {
  const mood = yield* ServerMood;
  const router = yield* Router.Router;

  yield* Ref.set(mood, "late");

  yield* Effect.forEach(presses, (name) => app.click(button(name)), {
    concurrency: 1,
  });

  yield* router.push(AppRoute.Profile());

  yield* app.expect(HtmlLocator.role("heading", { name: "Profile" })).toExist();

  yield* router.back;

  yield* Ref.set(mood, "well");

  yield* TestClock.adjust("1 minute");
});

/** Makes a change in another tab, and returns to this one ten minutes later. */
export const changeElsewhere = <A, E>(
  change: (louver: LouverClient["Service"]) => Effect.Effect<A, E>
) =>
  asSomebodyElse(change).pipe(
    Effect.andThen(TestClock.adjust("10 minutes")),
    Effect.andThen(comeBack)
  );
