import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import {
  browserAt,
  goToAuditLog,
  openApp,
  openAppIn,
  savedPage,
} from "#test/setup/browser.ts";
import { kiosk, production, staging } from "#test/setup/kiosk.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { segmentOf } from "#test/setup/louver/segments/known.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary } from "#test/setup/new-checkout.ts";
import { english, german } from "#test/setup/translators.ts";

const { label, role } = HtmlLocator;

const list = "/projects/kiosk/segments";
const segment = (number: number) => role("link", { name: `Segment ${number}` });
const more = role("button", { name: "Show more segments" });
const search = role("searchbox", { name: "Search segments" });
const auditLog = role("heading", { name: "Audit log" });

const many = {
  isSignedIn: true,
  moreSegments: Arr.makeBy(119, (index) => segmentOf(index + 2)),
};

layer(browserAt("/"))("the end of a list of too many segments", (it) => {
  it.effect.each([
    ["en", "This list ends after 50 segments. Search to find the others."],
    [
      "de",
      "Die Liste endet nach 50 Segmenten. Die übrigen findest du mit der Suche.",
    ],
  ] as const)("says how to find the rest in %s", ([language, text]) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EndOfList, {
        language,
        of: "segments",
      });

      yield* play.expect(Locator.text(text)).toExist();

      yield* play.expect(more).toBeAbsent();
    })
  );
});

layer(browserAt(list, many), { buildPerTest: true })(
  "a long list of segments",
  (it) => {
    it.effect("draws the first segments, and more as a person scrolls on", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(segment(50)).toExist();

        yield* app.expect(segment(51)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(segment(100)).toExist();

        yield* app.expect(segment(101)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(segment(120)).toExist();

        yield* app.expect(more).toBeAbsent();
      })
    );

    it.effect("tells a screen reader how long the whole list is", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("table"))
          .toHaveAttribute("aria-rowcount", "121");
      })
    );

    it.effect(
      "goes on with a button, and leads the keyboard to the next segment",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(more);

          yield* app.expect(segment(51)).toBeFocused();

          yield* app.click(more);

          yield* app.expect(segment(101)).toBeFocused();
        })
    );

    it.effect("is as long as before when a person comes back much later", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(more);

        yield* app.expect(segment(100)).toExist();

        yield* goToAuditLog(kiosk);

        yield* app.expect(auditLog).toExist();

        yield* TestClock.adjust("10 minutes");

        yield* router.back;

        yield* app.expect(segment(100)).toExist();
      })
    );

    it.effect("does not go into the browser history", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(segment(2)).toExist();

        yield* goToAuditLog(kiosk);

        yield* router.back;

        const saved = yield* savedPage;

        expect(saved).toContain("SegmentsPage");

        expect(saved).not.toContain("Segment 2");
      })
    );

    it.effect("opens a new segment that comes after the first ones", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("button", { name: "New segment" }));

        yield* app.type(label("Name"), "Zebras");

        yield* app.submit(label("Name"));

        yield* app.expect(role("heading", { name: "Zebras" })).toExist();
      })
    );
  }
);

layer(browserAt(list, many), { buildPerTest: true })(
  "the search for a segment",
  (it) => {
    it.effect(
      "finds one that is not on the page, and stays in the address",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* app.type(search, "segment 117");

          yield* app.expect(segment(117)).toExist();

          yield* app.expect(segment(2)).toBeAbsent();

          expect(router.location().url).toBe(`${list}?query=segment+117`);

          yield* goToAuditLog(kiosk);

          yield* app.expect(auditLog).toExist();

          yield* router.back;

          yield* app.expect(segment(117)).toExist();

          yield* app.expect(search).toHaveValue("segment 117");
        })
    );

    it.effect("keeps the segments and the text without a connection", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;
        const notice = Locator.text(english.text("connection.cannotSearch"));

        yield* app.expect(segment(2)).toExist();

        yield* Ref.set(server, "gone");

        yield* app.type(search, "117");

        yield* app.expect(notice).toExist();

        yield* app.expect(segment(2)).toExist();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(segment(2)).toBeAbsent();

        yield* app.expect(segment(117)).toExist();

        yield* app.expect(notice).toBeAbsent();
      })
    );

    it.effect("asks only for what the address says when it tries again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;
        const calls = yield* ServerCalls;

        yield* app.expect(segment(2)).toExist();

        yield* Ref.set(server, "gone");

        yield* app.type(search, "117");

        yield* Ref.set(server, "well");

        yield* Ref.set(calls, []);

        yield* TestClock.adjust("1 minute");

        yield* app.expect(segment(117)).toExist();

        const all = yield* Ref.get(calls);

        expect(
          Arr.filter(all, (call) => call === "segments.page")
        ).toHaveLength(1);
      })
    );
  }
);

layer(browserAt(`${list}?env=staging&query=segment+11`, many), {
  buildPerTest: true,
})("a link to a search for segments", (it) => {
  it.effect.each([
    ["en", english, "11 of 120 segments"],
    ["de", german, "11 von 120 Segmenten"],
  ] as const)(
    "shows what fits in %s, with links to the same environment",
    ([language, i18n, count]) =>
      Effect.gen(function* () {
        const app = yield* openAppIn(language);

        yield* app.expect(segment(110)).toExist();

        yield* app.expect(segment(2)).toBeAbsent();

        yield* app
          .expect(segment(11))
          .toHaveAttribute("href", `${list}/segment-11?env=staging`);

        yield* app.expect(Locator.text(count)).toExist();

        yield* app
          .expect(role("cell", { name: i18n.text("flags.state.new") }))
          .toExist();
      })
  );
});

const inUse = {
  isSignedIn: true,
  segmentUses: [
    { environmentId: production.id, flagId: flagOf(1).id },
    { environmentId: production.id, flagId: flagOf(2).id },
    { environmentId: staging.id, flagId: flagOf(1).id },
  ],
};

layer(browserAt(list, inUse))(
  "the list of segments that flags use in several environments",
  (it) => {
    it.effect("counts the flags in the environment on the screen", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(role("cell", { name: "2 flags" })).toExist();

        yield* router.navigate(`${list}?env=staging`);

        yield* app.expect(role("cell", { name: "1 flag" })).toExist();
      })
    );
  }
);

layer(
  browserAt(`${list}?env=canary`, { isSignedIn: true, withoutSegments: true })
)(
  "a project without segments, in an environment that is not there yet",
  (it) => {
    it.effect("notices the environment as soon as somebody creates it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("heading", { name: "This environment does not exist" }))
          .toExist();

        yield* createCanary;

        yield* app
          .expect(role("heading", { name: "No segment yet" }))
          .toExist();
      })
    );
  }
);
