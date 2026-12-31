import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { addKeys, browserAt, openApp, saveDraft } from "#test/setup/browser.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import {
  goToBeta,
  goToSegments,
  saveBeta,
} from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const page = "/projects/kiosk/segments/beta";
const review = role("dialog", { name: "Save in Production?" });

const countLoads = Effect.gen(function* () {
  const calls = yield* ServerCalls;
  const all = yield* Ref.get(calls);

  return Arr.countBy(all, (call) => call === "segments.getConfig");
});

const theirs = {
  excluded: [],
  included: [{ keys: ["ben", "cem"], kind: "user" }],
  rules: [],
};

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "the saved members of a segment",
  (it) => {
    it.effect.each(["behind", "well"] as const)(
      "are there after a save without a load when the server is %s",
      (now) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;
          const calls = yield* ServerCalls;

          yield* addKeys(app, "ann");

          yield* Ref.set(mood, now);

          yield* Ref.set(calls, []);

          yield* saveDraft(app);

          yield* app.expect(role("link", { name: "History 2" })).toExist();

          yield* lateAnswer;

          yield* app.expect(Locator.text("Saved in Production")).toExist();

          yield* goToSegments;

          yield* app.expect(role("link", { name: "Beta testers" })).toExist();

          yield* goToBeta();

          yield* app.expect(button("Person is ben or ann")).toExist();

          const loads = yield* countLoads;

          assert.strictEqual(loads, 0);
        })
    );

    it.effect("load once when somebody else saves before the answer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const calls = yield* ServerCalls;

        yield* addKeys(app, "ann");

        yield* Ref.set(mood, "behind");

        yield* Ref.set(calls, []);

        yield* saveDraft(app);

        yield* Ref.set(mood, "well");

        yield* saveBeta(theirs, 2);

        yield* app.expect(role("link", { name: "History 3" })).toExist();

        yield* lateAnswer;

        yield* app.expect(button("Person is ben or cem")).toExist();

        const loads = yield* countLoads;

        assert.strictEqual(loads, 1);
      })
    );

    it.effect("are saved when only the answer gets lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* addKeys(app, "ann");

        yield* Ref.set(mood, "mute");

        yield* saveDraft(app);

        yield* app.expect(Locator.text("Saved in Production")).toExist();

        yield* app.expect(button("Person is ben or ann")).toExist();
      })
    );

    it.effect("are saved without the live connection too", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* addKeys(app, "ann");

        yield* Ref.set(mood, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* Ref.set(mood, "mute");

        yield* saveDraft(app);

        yield* app.expect(role("link", { name: "History 2" })).toExist();

        yield* app.expect(Locator.text("Saved in Production")).toExist();
      })
    );

    it.effect("stay in the draft when there are too many of them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* addKeys(app, "ann");

        yield* Ref.set(mood, "full");

        yield* saveDraft(app);

        yield* app
          .expect(
            Locator.text(/the segment is too large.*at most 1 MB/u).pipe(
              Locator.inside(review)
            )
          )
          .toExist();

        yield* app.expect(button("Person is ben or ann")).toExist();
      })
    );
  }
);
