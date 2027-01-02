import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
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
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { createCanary } from "#test/setup/new-checkout.ts";
import { createItem } from "#test/setup/pages/details-form.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import { english, german } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const { address: list, row: segment, withRows } = lists.segments;
const search = role("searchbox", { name: "Search segments" });

const many = withRows(120);

layer(browserAt(list, many), { buildPerTest: true })(
  "a long list of segments",
  (it) => {
    it.effect("is not kept for the way back", () =>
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

        yield* createItem(app, "segment", "Zebras");

        yield* app.expect(role("heading", { name: "Zebras" })).toExist();
      })
    );
  }
);

layer(browserAt(list, many), { buildPerTest: true })(
  "the search for a segment",
  (it) => {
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
