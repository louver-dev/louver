import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp, saveDraft } from "#test/setup/browser.ts";
import { segmentOf } from "#test/setup/louver/segments/known.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, link } from "#test/setup/pages/by-name.ts";
import {
  addRule,
  field,
  many,
  openList,
  openRule,
  option,
  search,
} from "#test/setup/pages/segment-field.ts";
import {
  deleteBeta,
  deleteSegment,
  renameBeta,
} from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const missing = Locator.text("Choose a segment.");

layer(browserAt(flagPage, many), { buildPerTest: true })(
  "the field for a segment",
  (it) => {
    it.effect("gets the focus in a new rule, which has no segment yet", () =>
      Effect.gen(function* () {
        const app = yield* openRule;

        yield* app.expect(field).toBeFocused();

        yield* app.expect(field).toHaveText("Choose a segment");

        yield* app.expect(missing).toBeAbsent();

        yield* app.click(button("Complete rule 2"));

        yield* app.expect(missing).toExist();

        yield* app.expect(field).toBeFocused();
      })
    );

    it.effect(
      "finds one of many segments with the keyboard, and saves it",
      () =>
        Effect.gen(function* () {
          const app = yield* openList;
          const router = yield* Router.Router;

          yield* app.type(search, "segment 117");

          yield* app.expect(option).toHaveCount(1);

          yield* app.expect(Locator.text("1 of 120 segments")).toExist();

          expect(router.location().url).toBe(flagPage);

          yield* app.keydown(search, "Enter");

          yield* app.expect(field).toHaveText("Segment 117");

          yield* app.expect(missing).toBeAbsent();

          yield* saveDraft(app);

          yield* app.expect(button("Segment is Segment 117")).toExist();
        })
    );

    it.effect("shows the key when somebody deletes the picked segment", () =>
      Effect.gen(function* () {
        const app = yield* openList;

        yield* app.type(search, "segment 117");

        yield* app.keydown(search, "Enter");

        yield* app.expect(link("Open Segment 117")).toExist();

        yield* app.expect(field).toHaveText("Segment 117");

        yield* deleteSegment(segmentOf(117));

        yield* app.expect(field).toHaveText("segment-117");
      })
    );

    it.effect("shows the key also if the name never loaded", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* app.type(search, "segment 117");

        yield* Ref.set(mood, "nameless");

        yield* app.keydown(search, "Enter");

        yield* app.expect(field).toHaveText("Segment 117");

        yield* deleteSegment(segmentOf(117));

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(field).toHaveText("segment-117");
      })
    );

    it.effect("draws the first segments, and more as a person scrolls on", () =>
      Effect.gen(function* () {
        const app = yield* openList;

        yield* app.expect(option).toHaveCount(50);

        yield* app.expect(Locator.text("120 segments")).toExist();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(option).toHaveCount(100);

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(option).toHaveCount(120);
      })
    );

    it.effect("keeps the segments in sight when more of them do not load", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* app.expect(option).toHaveCount(50);

        yield* Ref.set(mood, "gone");

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app
          .expect(Locator.text(english.text("unavailable.connection")))
          .toExist();

        yield* app.expect(option).toHaveCount(50);

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(option).toHaveCount(100);
      })
    );

    it.effect("picks nothing with Enter before a person types", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.keydown(field, "ArrowDown");

        yield* app.keydown(search, "Enter");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(option).toHaveCount(50);

        yield* app.expect(field).toHaveText("Choose a segment");
      })
    );

    it.effect("forgets an Enter that Louver did not answer", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.keydown(field, "ArrowDown");

        yield* app.type(search, "117");

        yield* app.keydown(search, "Enter");

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(option).toHaveCount(1);

        yield* app.expect(field).toHaveText("Choose a segment");
      })
    );

    it.effect("waits with Enter for the segments that fit", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* app.expect(option).toHaveCount(50);

        yield* Ref.set(mood, "late");

        yield* app.type(search, "117");

        yield* app.keydown(search, "Enter");

        yield* app.expect(field).toHaveText("Choose a segment");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(field).toHaveText("Segment 117");
      })
    );

    it.effect("picks nothing if a person types on after Enter", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.type(search, "11");

        yield* app.keydown(search, "Enter");

        yield* app.type(search, "117");

        yield* TestClock.adjust("21 seconds");

        yield* app.expect(option).toHaveCount(1);

        yield* app.expect(field).toHaveText("Choose a segment");
      })
    );

    it.effect("waits with Enter also before the first segments are there", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.keydown(field, "ArrowDown");

        yield* app.type(search, "117");

        yield* app.keydown(search, "Enter");

        yield* TestClock.adjust("21 seconds");

        yield* app.expect(field).toHaveText("Segment 117");
      })
    );

    it.effect("says what is missing after Escape", () =>
      Effect.gen(function* () {
        const app = yield* openList;

        yield* app.keydown(search, "Escape");

        yield* app.expect(field).toHaveAttribute("aria-expanded", "false");

        yield* app.expect(missing).toExist();
      })
    );

    it.effect("does not miss anything after Back if nobody opened it", () =>
      Effect.gen(function* () {
        const router = yield* Router.Router;

        yield* leaveFor(`${flagPage}#content`);

        const app = yield* openRule;

        yield* router.back;

        yield* app.expect(field).toHaveText("Choose a segment");

        yield* app.expect(missing).toBeAbsent();
      })
    );

    it.effect("works without the live connection", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "deaf");

        const app = yield* openList;

        yield* app.type(search, "117");

        yield* app.expect(option).toHaveCount(1);
      })
    );

    it.effect("says that Louver does not answer, and tries again", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.keydown(field, "ArrowDown");

        yield* app
          .expect(Locator.text(english.text("unavailable.connection")))
          .toExist();

        yield* app.expect(option).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(option).toHaveCount(50);
      })
    );

    it.effect("asks for the segments only once a person opens it", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const calls = yield* ServerCalls;

        const before = yield* Ref.get(calls);

        expect(before).not.toContain("segments.page");

        yield* app.keydown(field, "ArrowDown");

        yield* app.expect(option).toHaveCount(50);

        const after = yield* Ref.get(calls);

        expect(after).toContain("segments.page");
      })
    );
  }
);

layer(browserAt(flagPage, many))("a segment in a draft", (it) => {
  it.effect("still has its name after another page", () =>
    Effect.gen(function* () {
      const app = yield* openList;

      yield* app.type(search, "segment 117");

      yield* app.keydown(search, "Enter");

      yield* visitProfile(app);

      yield* app
        .expect(Locator.text("Segment is Segment 117", { exact: false }))
        .toExist();
    })
  );
});

layer(browserAt(flagPage, many), { buildPerTest: true })(
  "the segment of a saved rule",
  (it) => {
    it.effect("gets the name that somebody else gives it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Segment is Beta testers"));

        yield* renameBeta("Night owls");

        yield* app.expect(field).toHaveText("Night owls");

        yield* app.expect(link("Open Night owls")).toExist();
      })
    );

    it.effect("shows only its key after somebody deleted it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Segment is Beta testers"));

        yield* deleteBeta;

        yield* app.expect(field).toHaveText("beta");

        yield* app.expect(button("Segment is beta")).toExist();

        yield* app.expect(link("Open Beta testers")).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flagPage, { ...withNewCheckout, withoutSegments: true }), {
  buildPerTest: true,
})("a flag in a project without segments", (it) => {
  it.effect("leads to the page for a new segment instead", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(link("New segment"))
        .toHaveAttribute("href", "/projects/kiosk/segments?env=production");

      yield* app.expect(addRule).toBeAbsent();
    })
  );
});
