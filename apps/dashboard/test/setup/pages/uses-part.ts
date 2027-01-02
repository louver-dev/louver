import { flagOf, serves } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { goToAuditLog } from "#test/setup/browser.ts";
import type { openApp } from "#test/setup/browser.ts";
import { kiosk, production, staging } from "#test/setup/kiosk.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

const numbers = Arr.range(1, 120);

/** The page with the flags that use the first segment. */
export const uses = "/projects/kiosk/segments/beta?view=uses";

/** What a person can do with these flags. */
export const usesPart = {
  more: role("button", { name: "Show more flags" }),
  search: role("searchbox", { name: "Search these flags" }),
};

/** Says that the flags with these numbers use the first segment in an environment. */
export const usesIn = (
  environment: typeof production,
  flags: readonly number[] = numbers
) =>
  Arr.map(flags, (number) => ({
    environmentId: environment.id,
    flagId: flagOf(number).id,
  }));

/** A server where 120 flags use the first segment. */
export const inUseByMany = {
  ...withNewCheckout,
  flags: Arr.map(numbers, (number) =>
    flagOf(number, { environments: [serves({ on: number > 1 })] })
  ),
  segmentUses: [...usesIn(production), ...usesIn(staging, [1, 2])],
};

/** Leaves the flags for ten minutes and goes back, while the server feels like `mood`. The fiber ends when the page has settled. */
export const goBackLater = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  mood: Mood
) {
  const router = yield* Router.Router;
  const server = yield* ServerMood;

  yield* goToAuditLog(kiosk);

  yield* app.expect(role("heading", { name: "Audit log" })).toExist();

  yield* TestClock.adjust("10 minutes");

  yield* Ref.set(server, mood);

  yield* router.back;

  return yield* router.settled.pipe(
    Stream.filter(({ location }) => location.url === uses),
    Stream.runHead,
    Effect.forkChild
  );
});

/** Changes which flags use the first segment on the server, and changes "New checkout" as well, so that open pages hear of it. */
export const changeUses = (now: Ref.Ref<Uses>, next: Uses) =>
  Ref.set(now, next).pipe(
    Effect.andThen(
      describeNewCheckout(`Flags that use the segment now: ${next.length}.`)
    )
  );
