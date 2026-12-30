import { expect, layer } from "@effect/vitest";
import { FlagIdSchema } from "@louver/contracts/id";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { flagOf, serves } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { loseAccess, returnMuchLater } from "../../setup/away.ts";
import { browserAt, openApp, savedPage } from "../../setup/browser.ts";
import { bakery, kiosk, production } from "../../setup/kiosk.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  createNightCheckout,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const review = role("dialog", { name: "Save in Production?" });

type Uses = (typeof SegmentOverviewSchema.Type)["uses"];

const usedBy = (number: number) => [
  { environmentId: production.id, flagId: flagOf(number).id },
];

const usesNow = Ref.makeUnsafe<Uses>(usedBy(1));

const openSegment = Ref.set(usesNow, usedBy(1)).pipe(Effect.andThen(openApp));

const withLateFlags = {
  ...withNewCheckout,
  usesNow,
  flags: [
    ...(withNewCheckout.flags ?? []),
    flagOf(2, { environments: [serves()] }),
  ],
  flagsDelay: "20 seconds",
  projects: [kiosk, bakery],
} as const;

layer(browserAt("/projects/kiosk/segments/beta", withLateFlags), {
  buildPerTest: true,
})("a segment that a person comes back to before its flags are there", (it) => {
  it.effect("says that the flags still load, not that there are none", () =>
    Effect.gen(function* () {
      const app = yield* openSegment;

      yield* TestClock.adjust("20 seconds");

      yield* app.click(button("Add keys"));

      yield* app.type(label("Keys"), "ann");

      yield* app.submit(label("Keys"));

      yield* Ref.set(usesNow, usedBy(2));

      yield* returnMuchLater(app, "well");

      yield* app.click(button("Review change"));

      yield* app
        .expect(review)
        .toHaveText(/The flags that use the segment are still loading/u);

      yield* TestClock.adjust("20 seconds");

      yield* app
        .expect(role("link", { name: "Flag 2" }).pipe(Locator.inside(review)))
        .toExist();
    })
  );

  it.effect("keeps what the person typed, and no flags in the history", () =>
    Effect.gen(function* () {
      const app = yield* openSegment;
      const server = yield* ServerMood;
      const name = label("Name");

      yield* TestClock.adjust("20 seconds");

      yield* app.expect(role("link", { name: "Used by 1" })).toExist();

      yield* app.click(button("Edit details"));

      yield* app.type(name, "Night owls");

      yield* returnMuchLater(app, "gone");

      const saved = yield* savedPage;

      expect(saved).toContain("Night owls");

      expect(saved).not.toContain("New checkout");

      yield* app.expect(name).toHaveValue("Night owls");

      yield* TestClock.adjust("1 minute");

      yield* Ref.set(server, "well");

      yield* TestClock.adjust("2 minutes");

      yield* app.expect(role("link", { name: "Used by 1" })).toExist();

      yield* app.expect(name).toHaveValue("Night owls");
    })
  );

  it.effect("keeps the flags in sight while the tab connects again", () =>
    Effect.gen(function* () {
      const app = yield* openSegment;
      const server = yield* ServerMood;
      const usedByOne = role("link", { name: "Used by 1" });

      yield* returnMuchLater(app, "well");

      yield* TestClock.adjust("20 seconds");

      yield* app.expect(usedByOne).toExist();

      yield* Ref.set(server, "deaf");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(Locator.text(/connecting again/iu)).toExist();

      yield* app.expect(usedByOne).toExist();
    })
  );
});

const failed = Locator.text(
  "Louver could not load which flags use the segment."
);

const loading = Locator.text(/still loading/u);
const none = Locator.text(/No (?:active )?flag uses/u);
const retry = button("Try again");
const newCheckout = role("link", { name: "New checkout" });
const uses = "/projects/kiosk/segments/beta?view=uses";

const inUse = {
  ...withNewCheckout,
  projects: [kiosk, bakery],
  segmentUses: usedBy(1),
};

const saysThatTheyDidNotLoad = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  place: Locator.Locator
) {
  yield* app.expect(failed.pipe(Locator.inside(place))).toExist();

  yield* app.expect(retry.pipe(Locator.inside(place))).toExist();

  yield* app.expect(loading).toBeAbsent();

  yield* app.expect(none).toBeAbsent();
});

const openWithoutFlags = Effect.gen(function* () {
  const server = yield* ServerMood;

  yield* Ref.set(server, "flagless");

  return yield* openApp;
});

layer(browserAt(uses, inUse), { buildPerTest: true })(
  "a segment whose flags do not load",
  (it) => {
    it.effect("lets the person try again until they are there", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutFlags;
        const server = yield* ServerMood;

        yield* saysThatTheyDidNotLoad(app, role("main"));

        yield* app.click(retry);

        yield* saysThatTheyDidNotLoad(app, role("main"));

        yield* Ref.set(server, "well");

        yield* app.click(retry);

        yield* app.expect(newCheckout).toExist();

        yield* app.expect(retry).toBeAbsent();
      })
    );

    it.effect("says the same while the page tries again by itself", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutFlags;
        const server = yield* ServerMood;

        yield* saysThatTheyDidNotLoad(app, role("main"));

        yield* Ref.set(server, "late");

        yield* TestClock.adjust("65 seconds");

        yield* app.expect(retry).toHaveAttribute("aria-disabled", "true");

        yield* saysThatTheyDidNotLoad(app, role("main"));

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(newCheckout).toExist();
      })
    );

    it.effect("does not call it unused in the question of its delete", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutFlags;
        const server = yield* ServerMood;
        const question = role("alertdialog");

        yield* app.click(button("Delete"));

        yield* saysThatTheyDidNotLoad(app, question);

        yield* Ref.set(server, "well");

        yield* app.click(retry.pipe(Locator.inside(question)));

        yield* app.expect(newCheckout.pipe(Locator.inside(question))).toExist();

        const result = role("status").pipe(Locator.inside(question));

        yield* app.expect(result).toBeFocused();

        yield* app
          .expect(result)
          .toHaveText("The rules of these flags ask for the segment.");
      })
    );

    it.effect("does not show them any more once the project is refused", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(newCheckout).toExist();

        yield* loseAccess;

        yield* app.expect(newCheckout).toBeAbsent();

        yield* saysThatTheyDidNotLoad(app, role("main"));
      })
    );

    it.effect("waits for the person once the project is refused", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(newCheckout).toExist();

        yield* returnMuchLater(app, "closed");

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("3 minutes");

        yield* app.expect(newCheckout).toBeAbsent();

        yield* saysThatTheyDidNotLoad(app, role("main"));

        yield* app.click(retry);

        yield* app.expect(newCheckout).toExist();
      })
    );
  }
);

layer(browserAt("/projects/kiosk/segments/beta", inUse), {
  buildPerTest: true,
})(
  "a segment that a person comes back to and whose flags do not load",
  (it) => {
    it.effect("keeps the review open and what the person typed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;
        const keys = label("Keys");

        yield* app.click(button("Add keys"));

        yield* app.type(keys, "ann");

        yield* app.submit(keys);

        yield* app.click(button("Add keys"));

        yield* app.type(keys, "bob");

        yield* returnMuchLater(app, "flagless");

        yield* app.click(button("Review change"));

        yield* saysThatTheyDidNotLoad(app, review);

        yield* Ref.set(server, "well");

        yield* app.click(retry.pipe(Locator.inside(review)));

        yield* app.expect(newCheckout.pipe(Locator.inside(review))).toExist();

        yield* app.click(button("Keep editing"));

        yield* app.expect(keys).toHaveValue("bob");
      })
    );
  }
);

layer(browserAt(uses, { ...inUse, segmentUses: [] }), { buildPerTest: true })(
  "a segment that no flag uses and whose flags do not load",
  (it) => {
    it.effect("says in the question of its delete that it knows it now", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutFlags;
        const server = yield* ServerMood;
        const again = retry.pipe(Locator.inside(role("alertdialog")));

        yield* app.click(button("Delete"));

        yield* app.focus(again);

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("2 minutes");

        yield* app.expect(again).toBeAbsent();

        yield* app.expect(Locator.text("No flag uses it.")).toBeFocused();
      })
    );

    it.effect("says in the question of its delete how a retry ended", () =>
      Effect.gen(function* () {
        const app = yield* openWithoutFlags;
        const server = yield* ServerMood;
        const question = role("alertdialog");
        const result = Locator.text("No flag uses it.");

        yield* app.click(button("Delete"));

        yield* app.expect(result).toBeAbsent();

        yield* Ref.set(server, "well");

        yield* app.click(retry.pipe(Locator.inside(question)));

        yield* app.expect(result).toBeFocused();
      })
    );
  }
);

const newFlag = "019c0000-0000-7000-8000-000000000101";

const usedByNew = {
  ...withNewCheckout,
  segmentUses: [
    { environmentId: production.id, flagId: FlagIdSchema.make(newFlag) },
  ],
};

layer(browserAt(uses, usedByNew))(
  "a segment whose new use arrives before its flag",
  (it) => {
    it.effect("does not say that no flag uses it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(loading).toExist();

        yield* app.expect(none).toBeAbsent();

        yield* app.expect(role("link", { name: "Used by" })).toExist();

        yield* createNightCheckout;

        yield* app.expect(role("link", { name: "Night checkout" })).toExist();

        yield* app.expect(loading).toBeAbsent();
      })
    );
  }
);
