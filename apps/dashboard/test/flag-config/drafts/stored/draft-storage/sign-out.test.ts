import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as TestHost from "effect/ui/testing/TestHost";

import { BrowserStorage } from "#dashboard/session/browser-storage.ts";
import { browserStorage } from "#test/flag-config/browser-storage.ts";
import {
  copyDraft,
  storeDraft,
  storedDrafts,
} from "#test/flag-config/stored-drafts.ts";
import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const review = button("Review change");
const confirm = button("Sign out and lose drafts");

const isChange = Predicate.or(
  Predicate.isTagged("SubscriptionStarted"),
  Predicate.isTagged("SubscriptionStopped")
);

const removeAnn = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button("Person is ann"));

  yield* app.click(button("Remove ann"));
});

const signOut = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button(lena.name));

  yield* app.click(role("menuitem", { name: "Sign out" }));
});

const finishSignOut = Effect.gen(function* () {
  const loads = yield* PageLoads;

  yield* TestClock.adjust("11 seconds");

  yield* TestHost.settle;

  assert.deepStrictEqual(loads.all(), ["/sign-in"]);
});

const tellNoTab = Effect.map(BrowserStorage, ({ events }) => {
  events.addEventListener("storage", (event) => {
    event.stopImmediatePropagation();
  });
});

const watchRemovals = Effect.gen(function* () {
  const { events } = yield* BrowserStorage;
  const loads = yield* PageLoads;
  const pagesAtRemovals: string[] = [];

  events.addEventListener("storage", () => {
    pagesAtRemovals.push(...loads.all());
  });

  return pagesAtRemovals;
});

const atFlag = Layer.mergeAll(
  browserAt(flagPage, withNewCheckout),
  browserStorage()
);

layer(atFlag, { buildPerTest: true })("a draft at the sign-out", (it) => {
  it.effect("goes away", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* signOut(app);

      yield* app.click(confirm);

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );

  it.effect("goes away before the sign-in opens, also with 1,000 others", () =>
    Effect.gen(function* () {
      yield* openApp.pipe(
        Effect.flatMap((app) => app.click(flagSwitch)),
        Effect.scoped
      );

      yield* copyDraft(1000);

      const app = yield* openApp;

      yield* app.expect(review).toExist();

      yield* signOut(app);

      const pagesAtRemovals = yield* watchRemovals;

      yield* app.click(confirm);

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(
        { afterSignOut, pagesAtRemovals },
        {
          afterSignOut: [],
          pagesAtRemovals: [],
        }
      );
    })
  );

  it.effect("goes away when the tab has not heard of it yet", () =>
    Effect.gen(function* () {
      yield* tellNoTab;

      const left = yield* openApp;
      const right = yield* openApp;

      yield* right.expect(flagSwitch).toExist();

      yield* left.click(flagSwitch);

      yield* TestClock.adjust("1 second");

      yield* signOut(right);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );

  it.effect("goes away when it is too old for a new page", () =>
    Effect.gen(function* () {
      yield* tellNoTab;

      const app = yield* openApp;

      yield* app.click(flagSwitch);

      const drafts = yield* storedDrafts;

      yield* Effect.forEach(
        drafts,
        ({ key, record }) =>
          storeDraft(key, { ...record, changedAt: "1969-11-01T00:00:00Z" }),
        { concurrency: 1 }
      );

      yield* signOut(app);

      yield* app.click(confirm);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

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

      yield* signOut(right);

      yield* right.click(confirm);

      yield* TestClock.adjust("31 seconds");

      yield* TestHost.settle;

      const afterLateSave = yield* storedDrafts;

      assert.deepStrictEqual(afterLateSave, []);
    })
  );

  it.effect("goes away when the person agrees to that at the next try", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "gone");

      yield* signOut(left);

      yield* Ref.set(mood, "well");

      yield* right.click(flagSwitch);

      yield* left.click(button("Sign out"));

      yield* left.click(confirm);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );

  it.effect("goes away at the next try, as another tab has changed it", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* left.click(flagSwitch);

      yield* right.expect(review).toExist();

      yield* signOut(left);

      yield* Ref.set(mood, "gone");

      yield* left.click(confirm);

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 second");

      yield* removeAnn(right);

      yield* TestClock.adjust("1 second");

      yield* left.click(confirm);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );

  it.effect("stays when another tab starts it meanwhile", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* right.expect(flagSwitch).toExist();

      yield* Ref.set(mood, "late");

      yield* signOut(left);

      yield* TestClock.adjust("1 second");

      yield* right.click(flagSwitch);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut.length, 1);
    })
  );

  it.effect("stays when another tab changes it meanwhile", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* left.click(flagSwitch);

      yield* right.expect(review).toExist();

      yield* signOut(left);

      yield* Ref.set(mood, "late");

      yield* left.click(confirm);

      yield* TestClock.adjust("1 second");

      const givenUp = yield* storedDrafts;

      yield* removeAnn(right);

      const changed = yield* storedDrafts;

      assert.notDeepEqual(changed, givenUp);

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, changed);
    })
  );

  it.effect("goes away when another tab changes it and undoes that", () =>
    Effect.gen(function* () {
      const left = yield* openApp;
      const right = yield* openApp;
      const mood = yield* ServerMood;

      yield* left.click(flagSwitch);

      yield* right.expect(review).toExist();

      yield* signOut(left);

      yield* Ref.set(mood, "late");

      yield* left.click(confirm);

      yield* TestClock.adjust("1 second");

      yield* removeAnn(right);

      yield* right.click(button("Undo"));

      yield* finishSignOut;

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );
});

const inFullBrowser = Layer.mergeAll(
  browserAt(flagPage, withNewCheckout),
  browserStorage({ writes: 0 })
);

layer(inFullBrowser)("a draft that the browser cannot keep", (it) => {
  it.effect("does not hold the tab back after the sign-out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* signOut(app);

      yield* app.click(confirm);

      const warnings = Arr.filter(
        app.root.log(),
        (entry) => isChange(entry) && entry.name === "WarnBeforeLeaving"
      );

      assert.deepStrictEqual(
        Arr.map(warnings, ({ _tag }) => _tag),
        ["SubscriptionStarted", "SubscriptionStopped"]
      );
    })
  );
});

const inAlmostFullBrowser = Layer.mergeAll(
  browserAt(flagPage, withNewCheckout),
  browserStorage({ writes: 1 })
);

layer(inAlmostFullBrowser)("an old draft in a full browser", (it) => {
  it.effect("goes away at the sign-out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(flagSwitch);

      yield* removeAnn(app);

      yield* signOut(app);

      yield* app.click(confirm);

      const afterSignOut = yield* storedDrafts;

      assert.deepStrictEqual(afterSignOut, []);
    })
  );
});
