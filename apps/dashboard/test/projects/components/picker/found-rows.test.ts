import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { returnLater } from "#test/setup/away.ts";
import { browserAt, openAppIn } from "#test/setup/browser.ts";
import { segmentOf } from "#test/setup/louver/segments/known.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";
import {
  field,
  many,
  openList,
  openRule,
  option,
  search,
} from "#test/setup/pages/segment-field.ts";
import { english, german } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const list = role("dialog", { name: "Segment" });

const end = Locator.className("h-64").pipe(Locator.inside(list));

const loading = Locator.text(english.text("unavailable.loading")).pipe(
  Locator.inside(list)
);

layer(browserAt(flagPage, many), { buildPerTest: true })(
  "a search for a segment on a slow connection",
  (it) => {
    it.effect("says that it is running only if it takes long", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        const all = Locator.text("120 segments");

        yield* app.expect(all).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(search, "117");

        yield* app.expect(all).toExist();

        yield* app.expect(loading).toBeAbsent();

        yield* TestClock.adjust("1 second");

        yield* app.expect(all).toBeAbsent();

        yield* app.expect(loading).toExist();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(loading).toBeAbsent();

        yield* app.expect(Locator.text("1 of 120 segments")).toExist();

        yield* app.type(search, "118");

        yield* app.expect(loading).toBeAbsent();
      })
    );

    it.effect("does not say so at once after a person went back", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.type(search, "117");

        yield* TestClock.adjust("1 second");

        yield* app.expect(loading).toExist();

        yield* app.type(search, "");

        yield* app.expect(Locator.text("120 segments")).toExist();

        yield* app.type(search, "118");

        yield* app.expect(loading).toBeAbsent();
      })
    );

    it.effect("says so also before the first segments are there", () =>
      Effect.gen(function* () {
        const app = yield* openRule;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "late");

        yield* app.keydown(field, "ArrowDown");

        yield* app.expect(loading).toBeAbsent();

        yield* app.expect(list).toHaveAttribute("data-arriving", "");

        yield* TestClock.adjust("1 second");

        yield* app.expect(loading).toExist();

        yield* app.expect(list).toHaveAttribute("data-arriving", false);
      })
    );
  }
);

layer(browserAt(flagPage, many), { buildPerTest: true })(
  "a search for a segment without a connection",
  (it) => {
    const problem = Locator.text(english.text("unavailable.connection"));

    it.effect("says so all the time while the field tries again", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "117");

        yield* app.expect(problem).toExist();

        yield* Ref.set(mood, "late");

        yield* TestClock.adjust("5 seconds");

        yield* app.expect(problem).toExist();

        yield* app.expect(Locator.text("120 segments")).toBeAbsent();
      })
    );

    it.effect("does not show the segments of the search before", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* app.expect(option).toHaveCount(50);

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "117");

        yield* app.expect(problem).toExist();

        yield* app.expect(option).toBeAbsent();
      })
    );

    it.effect("looks for the end of the list again after that", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* app.expect(end).toExist();

        yield* Ref.set(mood, "gone");

        yield* returnLater;

        yield* app.expect(problem).toExist();

        yield* app.expect(option).toHaveCount(50);

        yield* app.expect(end).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(option).toHaveCount(100);
      })
    );

    it.effect("forgets how long it took once a person types again", () =>
      Effect.gen(function* () {
        const app = yield* openList;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "fading");

        yield* app.type(search, "117");

        yield* TestClock.adjust("1 second");

        yield* app.expect(loading).toExist();

        yield* TestClock.adjust("9 seconds");

        yield* app.expect(problem).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(search, "118");

        yield* app.expect(loading).toBeAbsent();
      })
    );
  }
);

const teams = {
  ...withNewCheckout,
  moreSegments: Arr.map(["Kiosk team", "Team", "Team Berlin"], (name, index) =>
    segmentOf(index + 2, { name: NameSchema.make(name) })
  ),
};

layer(browserAt(flagPage, teams), { buildPerTest: true })(
  "the field for a segment whose name is also a part of others",
  (it) => {
    it.effect("picks the one with exactly this name with Enter", () =>
      Effect.gen(function* () {
        const app = yield* openList;

        yield* app.type(search, "Team");

        yield* app.keydown(search, "Enter");

        yield* app.expect(field).toHaveText("Team");
      })
    );
  }
);

layer(browserAt(flagPage, many), { buildPerTest: true })(
  "the field for a segment in another language",
  (it) => {
    it.effect.each([
      [
        "en",
        english,
        {
          add: "Add rule for a segment",
          count: "11 of 120 segments",
          empty: "Choose a segment",
          none: "“zebra” is not in a name, key or description.",
          search: "Search segments",
        },
      ],
      [
        "de",
        german,
        {
          add: "Regel für ein Segment",
          count: "11 von 120 Segmenten",
          empty: "Segment auswählen",
          none: "„zebra“ steht in keinem Namen, Schlüssel und keiner Beschreibung.",
          search: "Segmente suchen",
        },
      ],
    ] as const)("speaks %s", ([language, i18n, words]) =>
      Effect.gen(function* () {
        const app = yield* openAppIn(language);

        const picker = role("combobox", {
          name: i18n.text("condition.segment"),
        });

        const typed = role("combobox", { name: words.search });

        yield* app.click(button(words.add));

        yield* app.expect(picker).toHaveText(words.empty);

        yield* app.keydown(picker, "ArrowDown");

        yield* app.type(typed, "segment 11");

        yield* app.expect(Locator.text(words.count)).toExist();

        yield* app.type(typed, "zebra");

        yield* app.expect(Locator.text(words.none)).toExist();
      })
    );
  }
);
