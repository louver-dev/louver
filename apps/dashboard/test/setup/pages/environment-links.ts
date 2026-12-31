import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary } from "#test/setup/new-checkout.ts";
import { english } from "#test/setup/translators.ts";

import { link } from "./by-name.ts";

type App = Effect.Success<typeof openApp>;

const { role } = HtmlLocator;

/** The link to a flag or a segment in this environment. */
export const environmentLink = (name: string) =>
  link(new RegExp(`^${name}`, "u"));

/** Creates the environment "Canary", and checks that its link comes by itself. */
export const createAndFindCanary = Effect.fnUntraced(function* (app: App) {
  yield* app.expect(environmentLink("Staging")).toExist();

  yield* createCanary;

  yield* app.expect(environmentLink("Canary")).toExist();
});

/** Creates the environment "Canary" while the page cannot load environments, and checks that its link comes soon after they load again. */
export const createAndFindCanaryLater = Effect.fnUntraced(function* (app: App) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "placeless");

  yield* createCanary;

  yield* TestClock.adjust("10 seconds");

  yield* app.expect(environmentLink("Staging")).toExist();

  yield* app.expect(environmentLink("Canary")).toBeAbsent();

  yield* Ref.set(mood, "well");

  yield* TestClock.adjust("20 seconds");

  yield* app.expect(environmentLink("Canary")).toExist();
});

/** Goes from the list at this address to "Staging" without a connection, and checks that the page still names "Production". */
export const goToStagingOffline = Effect.fnUntraced(function* (
  app: App,
  list: string
) {
  const router = yield* Router.Router;
  const server = yield* ServerMood;

  yield* Ref.set(server, "gone");

  yield* router.navigate(`${list}?env=staging`);

  yield* app
    .expect(Locator.text(english.text("connection.cannotSearch")))
    .toExist();

  yield* app.expect(role("table", { name: /in Production/u })).toExist();

  yield* app.expect(link("Production")).toHaveAttribute("aria-current", "true");
});

/** Connects again after `goToStagingOffline`, and checks that the page names "Staging". */
export const arriveInStaging = Effect.fnUntraced(function* (app: App) {
  const server = yield* ServerMood;

  yield* Ref.set(server, "well");

  yield* TestClock.adjust("1 minute");

  yield* app.expect(link("Staging")).toHaveAttribute("aria-current", "true");
});
