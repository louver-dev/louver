import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { production } from "#test/setup/kiosk.ts";
import type { Uses } from "#test/setup/louver/flags.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import {
  goBackLater,
  inUseByMany,
  uses,
  usesIn,
  usesPart,
} from "#test/setup/pages/uses-part.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const link = (name: string) => role("link", { name });
const { more, search } = usesPart;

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

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      const settling = yield* goBackLater(app, "late");

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(link("Flag 100")).toBeAbsent();

      expect(settling.pollUnsafe()).toBeUndefined();

      yield* TestClock.adjust("1 minute");

      yield* Fiber.join(settling);

      yield* app.expect(link("Flag 100")).toExist();
    })
  );

  it.effect("finds one of them by its name, and counts the hits", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.type(search, "flag 12");

      yield* app
        .expect(Locator.text("2 of 120 flags that use the segment"))
        .toExist();

      yield* app.expect(link("Flag 120")).toExist();

      yield* app.expect(link("Flag 1")).toBeAbsent();

      expect(router.location().url).toBe(
        "/projects/kiosk/segments/beta?flags=flag+12&view=uses"
      );

      yield* app.click(button("Clear the search"));

      yield* app.expect(link("Flag 1")).toExist();

      yield* app.expect(search).toBeFocused();
    })
  );

  it.effect("starts a search with the first ones again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      yield* app.type(search, "flag");

      yield* app.expect(link("Flag 50")).toExist();

      yield* app.expect(link("Flag 51")).toBeAbsent();
    })
  );

  it.effect("keeps more of them for a space, which searches for nothing", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(more);

      yield* app.expect(link("Flag 100")).toExist();

      yield* app.type(search, " ");

      yield* app.expect(link("Flag 100")).toExist();
    })
  );

  it.effect("keeps the ones from before until a search has its answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* app.expect(link("Flag 1")).toExist();

      yield* Ref.set(server, "late");

      yield* app.type(search, "flag 120");

      yield* TestClock.adjust("5 seconds");

      yield* app.expect(link("Flag 1")).toExist();

      yield* app.expect(more).toBeAbsent();

      yield* app.expect(Locator.text("of 120", { exact: false })).toBeAbsent();

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(link("Flag 1")).toBeAbsent();

      yield* app.expect(link("Flag 120")).toExist();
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

  it.effect("finds the others with a search", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(search, "flag-6450");

      yield* app.expect(link("Flag 6450")).toExist();
    })
  );
});

layer(
  browserAt(`${uses}&flags=nothing`, {
    ...withNewCheckout,
    segmentUses: usesIn(production, [1]),
  })
)("a link with a search in the flags of a segment", (it) => {
  it.effect("says that it finds nothing, and lets the person clear it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(
          Locator.text(
            "No flag that uses the segment has this in its name or key."
          )
        )
        .toExist();

      yield* app.expect(link("Used by 1")).toExist();

      yield* app.click(button("Clear the search"));

      yield* app.expect(link("New checkout")).toExist();

      yield* app.expect(search).toBeFocused();
    })
  );
});

const usesNow = Ref.makeUnsafe<Uses>(usesIn(production, [1]));

layer(browserAt(uses, { ...withNewCheckout, usesNow }))(
  "the flags of a segment without a live connection",
  (it) => {
    it.effect("lose one that the person deletes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const key = label("Enter flag-1 to delete it");

        yield* app.expect(link("New checkout")).toExist();

        yield* Ref.set(mood, "deaf");

        yield* TestClock.adjust("2 minutes");

        yield* leaveFor(flagPage);

        yield* leaveFor(uses);

        yield* app.expect(link("New checkout")).toExist();

        yield* leaveFor(flagPage);

        yield* app.click(button("Delete"));

        yield* app.type(key, "flag-1");

        yield* Ref.set(usesNow, []);

        yield* app.submit(key);

        yield* app.expect(Locator.text("No flag yet")).toExist();

        yield* leaveFor(uses);

        yield* app.expect(link("Used by 0")).toExist();

        yield* app.expect(link("New checkout")).toBeAbsent();
      })
    );
  }
);
