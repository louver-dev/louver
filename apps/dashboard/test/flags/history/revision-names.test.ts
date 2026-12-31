import { expect, layer } from "@effect/vitest";
import { DescriptionSchema, NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  describeNewCheckout,
  flagPage,
  released,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { askedAfter, forStaff, staff } from "#test/setup/pages/staff.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";
import { english } from "#test/setup/translators.ts";

const renameStaff = asSomebodyElse((client) =>
  client["segments.update"]({
    description: DescriptionSchema.make(""),
    expectedRevision: staff.revision,
    name: NameSchema.make("Night shift"),
    projectId: kiosk.id,
    segmentId: staff.id,
  })
);

const withPast = {
  ...withNewCheckout,
  moreSegments: [staff],
  revisions: savedByJonas([forStaff, untouched]),
};

layer(browserAt(`${flagPage}?view=history`, withPast), { buildPerTest: true })(
  "a segment that only an older version of a flag uses",
  (it) => {
    it.effect("has its name in the history", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text("Segment is Our staff", { exact: false }))
          .toExist();
      })
    );

    it.effect("gets its name later if it did not load", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "nameless");

        const app = yield* openApp;

        yield* app
          .expect(Locator.text("Segment is staff", { exact: false }))
          .toExist();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app
          .expect(Locator.text("Segment is Our staff", { exact: false }))
          .toExist();
      })
    );

    it.effect("gets the new name from somebody else", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const asked = yield* askedAfter(renameStaff);

        yield* app
          .expect(Locator.text("Segment is Night shift", { exact: false }))
          .toExist();

        expect(asked).toHaveLength(1);
      })
    );
  }
);

const inParts = {
  ...withPast,
  pageSize: 2,
  revisions: savedByJonas([forStaff, untouched, untouched, released]),
};

layer(browserAt(`${flagPage}?view=history`, inParts), { buildPerTest: true })(
  "the segments of a long history",
  (it) => {
    it.effect("keep their names when the ones of older versions fail", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const known = Locator.text("Segment is Beta testers", { exact: false });

        yield* app.expect(known).toExist();

        yield* Ref.set(mood, "nameless");

        yield* app.click(button(english.text("history.more")));

        yield* app
          .expect(Locator.text("Segment is staff", { exact: false }))
          .toExist();

        yield* app.expect(known).toExist();
      })
    );

    it.effect("load again once for each part of the page that shows more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const before = yield* askedAfter(renameStaff);

        yield* app.click(button(english.text("history.more")));

        yield* app
          .expect(Locator.text("Segment is Night shift", { exact: false }))
          .toExist();

        const after = yield* askedAfter(describeNewCheckout("Changed"));

        expect([before.length, after.length]).toStrictEqual([1, 2]);
      })
    );
  }
);
