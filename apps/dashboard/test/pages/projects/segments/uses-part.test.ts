import { expect, layer } from "@effect/vitest";
import { flagOf, serves } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { kiosk, production, staging } from "#test/setup/kiosk.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const uses = "/projects/kiosk/segments/beta?view=uses";
const link = (name: string) => role("link", { name });
const more = button("Show more flags");
const numbers = Arr.range(1, 120);

const usesIn = (
  environment: typeof production,
  flags: readonly number[] = numbers
) =>
  Arr.map(flags, (number) => ({
    environmentId: environment.id,
    flagId: flagOf(number).id,
  }));

const inUseByMany = {
  ...withNewCheckout,
  flags: Arr.map(numbers, (number) =>
    flagOf(number, { environments: [serves({ on: number > 1 })] })
  ),
  segmentUses: [...usesIn(production), ...usesIn(staging, [1, 2])],
};

layer(browserAt(uses, inUseByMany), {
  buildPerTest: true,
})("a segment that many flags use", (it) => {
  it.effect("shows more of them on request, and the focus follows", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(link("Used by 120")).toExist();

      yield* app.expect(link("Flag 50")).toExist();

      yield* app.expect(link("Flag 51")).toBeAbsent();

      yield* app.focus(more);

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      yield* app.expect(more).toBeFocused();

      yield* app.click(more);

      yield* app.expect(link("Flag 101")).toBeFocused();

      yield* app.expect(more).toBeAbsent();
    })
  );

  it.effect("asks once for them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const calls = yield* ServerCalls;

      yield* app.expect(link("Flag 50")).toExist();

      yield* Ref.set(calls, []);

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      yield* TestClock.adjust("5 seconds");

      const asked = yield* Ref.get(calls);

      expect(
        Arr.filter(asked, (call) => call === "segments.uses")
      ).toHaveLength(1);
    })
  );

  it.effect("ends the way back only when they are there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;
      const server = yield* ServerMood;

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      yield* goToAuditLog(kiosk);

      yield* app.expect(role("heading", { name: "Audit log" })).toExist();

      yield* TestClock.adjust("10 minutes");

      yield* Ref.set(server, "late");

      yield* router.back;

      const settling = yield* router.settled.pipe(
        Stream.filter(({ location }) => location.url === uses),
        Stream.runHead,
        Effect.forkChild
      );

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(link("Flag 100")).toBeAbsent();

      expect(settling.pollUnsafe()).toBeUndefined();

      yield* TestClock.adjust("1 minute");

      yield* Fiber.join(settling);

      yield* app.expect(link("Flag 100")).toExist();
    })
  );

  it.effect("keeps the first ones while more do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* Ref.set(server, "flagless");

      yield* app.click(more);

      yield* app.expect(link("Flag 50")).toExist();

      yield* app.expect(more).toBeAbsent();

      yield* Ref.set(server, "well");

      yield* app.click(button("Try again"));

      yield* app.expect(link("Flag 100")).toExist();
    })
  );

  it.effect("names the first ones in the question of its delete", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const question = role("alertdialog");

      yield* app.click(button("Delete"));

      yield* app
        .expect(question)
        .toHaveText(/Flag 10On for everyoneand 110 more flags/u);

      yield* app
        .expect(link("Flag 11").pipe(Locator.inside(question)))
        .toBeAbsent();

      yield* app.expect(question).toHaveText(/StagingFlag 1.*Flag 2/u);
    })
  );
});

const pages = 7;
const tooMany = Arr.range(1, 6450);

layer(
  browserAt(uses, {
    ...withNewCheckout,
    flags: Arr.map(tooMany, (number) => flagOf(number)),
    segmentUses: usesIn(production, tooMany),
  })
)("a segment that more flags use than a page can show", (it) => {
  it.effect("ends with how many more there are", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* Effect.repeat(app.click(more), { times: pages - 1 });

      yield* app.expect(Locator.text("and 50 more flags")).toExist();

      yield* app.expect(more).toBeAbsent();
    })
  );
});
