import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as TestHost from "effect/ui/testing/TestHost";

import {
  browserStorage,
  openStorage,
} from "#test/flag-config/browser-storage.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  deleteNewCheckout,
  flagPage,
  turnOffNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";
import { saveBeta } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const review = button("Review change");

const isChange = Predicate.or(
  Predicate.isTagged("SubscriptionStarted"),
  Predicate.isTagged("SubscriptionStopped")
);

const isAsking = (app: Effect.Success<typeof openApp>) =>
  Option.exists(
    Arr.findLast(
      app.root.log(),
      (entry) => isChange(entry) && entry.name === "WarnBeforeLeaving"
    ),
    Predicate.isTagged("SubscriptionStarted")
  );

const storedKeys = Effect.gen(function* () {
  const storage = yield* openStorage;

  return Arr.flatMap(Arr.range(0, storage.length), (index) =>
    Arr.fromNullishOr(storage.key(index))
  );
});

const makeDraft = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(flagSwitch);

  yield* app.expect(review).toExist();
}).pipe(Effect.scoped);

const breakDraft = Effect.gen(function* () {
  const storage = yield* openStorage;
  const [key = ""] = yield* storedKeys;

  storage.setItem(key, '{"config":"of another version"}');
});

const openFlag = Effect.tap(openApp, (app) => app.expect(flagSwitch).toExist());

const removeRow = (row: ReturnType<typeof button>, remove: string) =>
  Effect.gen(function* () {
    const app = yield* openApp;

    yield* app.click(row);

    yield* app.click(button(remove));

    yield* app.expect(review).toExist();
  }).pipe(Effect.scoped);

const atFlag = Layer.mergeAll(
  browserAt(flagPage, withNewCheckout),
  browserStorage()
);

layer(atFlag, { buildPerTest: true })("a draft in the browser", (it) => {
  it.effect("is there for 30 days after the tab was closed", () =>
    Effect.gen(function* () {
      yield* makeDraft;

      yield* TestClock.adjust("29 days");

      yield* openApp.pipe(
        Effect.flatMap((app) => app.expect(review).toExist()),
        Effect.scoped
      );

      yield* TestClock.adjust("2 days");

      const app = yield* openFlag;

      yield* app.expect(review).toBeAbsent();

      const afterThirtyDays = yield* storedKeys;

      assert.deepStrictEqual(afterThirtyDays, []);
    })
  );

  it.effect(
    "goes away in the end when its flag is gone, also after a lost save",
    () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(flagSwitch);

          yield* app.click(review);

          yield* Ref.set(mood, "fading");

          yield* app.click(button("Save in Production"));

          yield* app.click(button("Keep editing"));

          yield* app.click(button("Undo"));

          yield* TestClock.adjust("31 seconds");

          yield* Ref.set(mood, "well");

          yield* deleteNewCheckout;

          yield* TestHost.settle;
        }).pipe(Effect.scoped);

        const afterLostSave = yield* storedKeys;

        yield* TestClock.adjust("30 days");

        yield* openApp;

        const afterThirtyDays = yield* storedKeys;

        assert.deepStrictEqual(
          [afterLostSave.length, afterThirtyDays],
          [1, []]
        );
      })
  );

  it.effect("goes away without an error when this version cannot read it", () =>
    Effect.gen(function* () {
      yield* makeDraft;

      yield* breakDraft;

      const app = yield* openFlag;

      yield* app.expect(review).toBeAbsent();

      const afterUnreadable = yield* storedKeys;

      assert.deepStrictEqual(afterUnreadable, []);
    })
  );

  it.effect("goes away when somebody else signs in", () =>
    Effect.gen(function* () {
      const storage = yield* openStorage;

      storage.setItem("louver:draft:/:jonas:somewhere", "a draft");

      storage.setItem("louver:draft:/tool/:jonas:somewhere", "a draft");

      yield* makeDraft;

      const keys = yield* storedKeys;

      assert.deepStrictEqual(keys.length, 2);

      assert.include(keys, "louver:draft:/tool/:jonas:somewhere");

      assert.isTrue(
        Arr.some(keys, Str.startsWith(`louver:draft:/:${lena.id}:`))
      );
    })
  );

  it.effect("goes away at the sign-out", () =>
    Effect.gen(function* () {
      yield* makeDraft;

      const app = yield* openApp;

      yield* app.click(role("button", { name: lena.name }));

      yield* app.click(role("menuitem", { name: "Sign out" }));

      yield* app.click(role("button", { name: "Sign out and lose drafts" }));

      const afterSignOut = yield* storedKeys;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );

  it.effect("does not come back from a tab that still saves it", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* left.click(flagSwitch);

      yield* right.expect(review).toExist();

      yield* left.click(review);

      yield* Ref.set(mood, "fading");

      yield* left.click(button("Save in Production"));

      yield* TestHost.settle;

      yield* Ref.set(mood, "well");

      yield* right.click(button(lena.name));

      yield* right.click(role("menuitem", { name: "Sign out" }));

      yield* right.click(button("Sign out and lose drafts"));

      yield* TestClock.adjust("31 seconds");

      yield* TestHost.settle;

      const afterLateSave = yield* storedKeys;

      assert.deepStrictEqual(afterLateSave, []);
    })
  );

  it.effect("ends when somebody else has saved the same meanwhile", () =>
    Effect.gen(function* () {
      yield* makeDraft;

      yield* turnOffNewCheckout;

      const app = yield* openFlag;

      yield* app.expect(review).toBeAbsent();

      const afterSameSave = yield* storedKeys;

      assert.deepStrictEqual(afterSameSave, []);
    })
  );

  it.effect("goes on top of what somebody else has saved meanwhile", () =>
    Effect.gen(function* () {
      yield* removeRow(button("Person is ann"), "Remove ann");

      yield* turnOffNewCheckout;

      const app = yield* openApp;

      yield* app.click(button("Put mine on top"));

      yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");

      yield* app.expect(button("Person is ann")).toBeAbsent();

      yield* app.expect(review).toExist();
    })
  );

  it.effect("shows in all tabs, and ends in all of them", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;

      yield* left.click(flagSwitch);

      yield* right.expect(review).toExist();

      yield* right.click(role("button", { name: "Discard" }));

      yield* left.expect(review).toBeAbsent();

      const afterDiscard = yield* storedKeys;

      assert.deepStrictEqual(afterDiscard, []);
    })
  );

  it.effect("needs no question before the tab closes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* TestHost.settle;

      assert.isFalse(isAsking(app));
    })
  );
});

layer(
  Layer.mergeAll(
    browserAt(flagPage, withNewCheckout),
    browserStorage({ isFull: true })
  )
)("a draft in a full browser", (it) => {
  it.effect("works, and the browser asks before the tab closes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(flagSwitch);

      yield* router.navigate("/profile");

      yield* router.navigate(flagPage);

      yield* app.expect(review).toExist();

      assert.isTrue(isAsking(app));
    })
  );
});

const rulesFor = (...plans: readonly string[]) => ({
  excluded: [],
  included: [],
  rules: Arr.map(plans, (plan) => ({
    conditions: [
      {
        attribute: "plan",
        kind: "organization",
        negate: false,
        test: { operator: "in" as const, values: [plan] },
        type: "attribute" as const,
      },
    ],
  })),
});

const ruleFor = (plan: string) =>
  role("button", { name: new RegExp(`plan is ${plan}`, "u") });

const atSegment = Layer.mergeAll(
  browserAt("/projects/kiosk/segments/beta", withNewCheckout),
  browserStorage()
);

layer(atSegment, { buildPerTest: true })(
  "a draft of a segment in the browser",
  (it) => {
    it.effect("goes on top of what somebody else has saved meanwhile", () =>
      Effect.gen(function* () {
        yield* removeRow(ruleFor("beta"), "Delete rule");

        yield* saveBeta(rulesFor("alpha", "beta"));

        const app = yield* openApp;

        yield* app.click(button("Put mine on top"));

        yield* app.expect(ruleFor("alpha")).toExist();

        yield* app.expect(ruleFor("beta")).toBeAbsent();
      })
    );

    it.effect("means the same rules in a tab that is open for longer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveBeta(rulesFor("alpha", "beta"));

        yield* app.expect(ruleFor("alpha")).toExist();

        yield* removeRow(ruleFor("beta"), "Delete rule");

        yield* app.expect(review).toExist();

        yield* saveBeta(rulesFor("alpha", "beta", "gamma"), 2);

        const onTop = button("Put mine on top");

        yield* app.expect(onTop).toExist();

        yield* app.click(onTop);

        yield* app.expect(ruleFor("gamma")).toExist();

        yield* app.expect(ruleFor("beta")).toBeAbsent();
      })
    );
  }
);
