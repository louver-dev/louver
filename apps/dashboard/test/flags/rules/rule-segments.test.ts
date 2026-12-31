import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  describeNewCheckout,
  flagPage,
  saveNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { addRule, field, search } from "#test/setup/pages/segment-field.ts";
import { askedAfter, forStaff, staff } from "#test/setup/pages/staff.ts";
import { createSegment } from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const changed = describeNewCheckout("Changed meanwhile");

const failed = Locator.text(english.text("check.segmentsFailed"));

layer(browserAt(flagPage, { ...withNewCheckout, moreSegments: [staff] }), {
  buildPerTest: true,
})("the segments in the rules of a flag", (it) => {
  it.effect("get their names when somebody else puts them there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* saveNewCheckout(forStaff, 2);

      yield* app.expect(button("Segment is Our staff")).toExist();
    })
  );

  it.effect("are asked for once after a change in the project", () =>
    Effect.gen(function* () {
      yield* openApp;

      const asked = yield* askedAfter(changed);

      expect(asked).toHaveLength(1);
    })
  );

  it.effect("show their keys while the names do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.expect(failed).toBeAbsent();

      yield* Ref.set(mood, "nameless");

      yield* saveNewCheckout(forStaff, 2);

      yield* app.expect(button("Segment is staff")).toExist();

      yield* app.expect(failed).toExist();

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(button("Segment is Our staff")).toExist();

      yield* app.expect(failed).toBeAbsent();
    })
  );

  it.effect("keep their names when the one of a picked segment fails", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(addRule);

      yield* app.keydown(field, "ArrowDown");

      yield* app.type(search, "staff");

      yield* app.expect(Locator.text("Our staff")).toExist();

      yield* Ref.set(mood, "nameless");

      yield* app.keydown(search, "Enter");

      yield* app.expect(field).toHaveText("Our staff");

      yield* app.expect(Locator.text("staff")).toExist();

      yield* app.expect(button("Segment is Beta testers")).toExist();

      yield* app.expect(failed).toBeAbsent();
    })
  );
});

const withoutRules = {
  ...withNewCheckout,
  revisions: savedByJonas([untouched, untouched]),
};

layer(browserAt(flagPage, withoutRules), { buildPerTest: true })(
  "a flag without a segment in its rules",
  (it) => {
    it.effect("asks for none after a change in the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const asked = yield* askedAfter(changed);

        yield* app.expect(Locator.text("Changed meanwhile")).toExist();

        expect(asked).toHaveLength(0);
      })
    );

    it.effect("asks again as soon as a draft has one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* askedAfter(changed);

        yield* app.click(addRule);

        yield* app.keydown(field, "ArrowDown");

        yield* app.type(search, "beta");

        yield* app.keydown(search, "Enter");

        yield* app.expect(field).toHaveText("Beta testers");

        const asked = yield* askedAfter(createNightCheckout);

        expect(asked).toHaveLength(1);
      })
    );

    it.effect("asks until it knows whether there is a segment", () =>
      Effect.gen(function* () {
        const calls = yield* ServerCalls;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "nameless");

        yield* openApp;

        yield* Ref.set(mood, "well");

        yield* Ref.set(calls, []);

        yield* TestClock.adjust("1 minute");

        const asked = yield* Ref.get(calls);

        expect(asked).toContain("segments.byKeys");
      })
    );
  }
);

layer(browserAt(flagPage, { ...withoutRules, withoutSegments: true }), {
  buildPerTest: true,
})("a flag in a project without segments", (it) => {
  it.effect("offers a rule for the first segment", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(button("Add rule")).toExist();

      yield* app.expect(addRule).toBeAbsent();

      yield* createSegment(staff);

      yield* app.expect(addRule).toExist();
    })
  );
});
