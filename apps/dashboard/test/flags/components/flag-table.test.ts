import { expect, layer } from "@effect/vitest";
import { flagOf, serves } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import {
  browserAt,
  goToAuditLog,
  openApp,
  savedPage,
} from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const { role } = HtmlLocator;

const names = Arr.makeBy(240, (index) => `Flag ${index + 1}`);

const flags = Arr.map(names, (name, index) =>
  flagOf(index + 1, {
    environments: index < 30 ? [serves()] : [],
    name: NameSchema.make(name),
  })
);

const flag = (number: number) => role("link", { name: `Flag ${number}` });

const more = role("button", { name: "Show more flags" });
const search = role("searchbox", { name: "Search flags" });
const moment = Locator.text("One moment");

layer(browserAt("/"))("the end of a list that is too long", (it) => {
  it.effect.each([
    [
      "en",
      "This list ends after 50 flags. Search or filter to find the others.",
    ],
    [
      "de",
      "Die Liste endet nach 50 Flags. Die übrigen findest du mit der Suche und den Filtern.",
    ],
  ] as const)("says how to find the rest in %s", ([language, text]) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EndOfList, { language, of: "flags" });

      yield* play.expect(Locator.text(text)).toExist();

      yield* play.expect(more).toBeAbsent();
    })
  );
});

const longList = browserAt("/projects/kiosk/flags", {
  flags,
  isSignedIn: true,
});

layer(longList, { buildPerTest: true })("a long list of flags", (it) => {
  it.effect(
    "draws the first flags, and larger parts as a person scrolls on",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(flag(50)).toExist();

        yield* app.expect(flag(51)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(100)).toExist();

        yield* app.expect(flag(101)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(200)).toExist();

        yield* app.expect(flag(201)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(240)).toExist();

        yield* app.expect(more).toBeAbsent();
      })
  );

  it.effect("tells a screen reader how long the whole list is", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("table")).toHaveAttribute("aria-rowcount", "243");

      yield* app
        .expect(role("row", { name: /^Not configured/u }))
        .toHaveAttribute("aria-rowindex", "33");

      yield* app
        .expect(role("row", { name: /^Flag 40 /u }))
        .toHaveAttribute("aria-rowindex", "43");

      yield* app
        .expect(role("rowheader", { name: "Not configured 210" }))
        .toExist();
    })
  );

  it.effect(
    "goes on with a button, and leads the keyboard to the next flag",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(more);

        yield* app.expect(flag(51)).toBeFocused();

        yield* app.click(more);

        yield* app.expect(flag(101)).toBeFocused();
      })
  );

  it.effect("says that it loads more flags, until they are there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const server = yield* ServerMood;

      yield* app.expect(flag(50)).toExist();

      yield* Ref.set(server, "late");

      yield* app.click(more);

      yield* app.expect(more).toBeFocused();

      yield* app.expect(more).toHaveAttribute("aria-disabled", "true");

      yield* app.expect(moment).toExist();

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(flag(51)).toBeFocused();

      yield* app.expect(moment).toBeAbsent();
    })
  );

  it.effect(
    "leaves the keyboard alone when a person asks for more flags and then searches",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(flag(50)).toExist();

        yield* Ref.set(server, "late");

        yield* app.click(more);

        yield* app.focus(search);

        yield* app.type(search, "flag");

        yield* TestClock.adjust("30 seconds");

        yield* Ref.set(server, "well");

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(100)).toExist();

        yield* app.expect(search).toBeFocused();
      })
  );

  it.effect(
    "leaves the keyboard alone when a person asks for more flags and goes to another place",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(flag(50)).toExist();

        yield* Ref.set(server, "late");

        yield* app.click(more);

        yield* app.focus(search);

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(flag(100)).toExist();

        yield* app.expect(search).toBeFocused();
      })
  );

  it.effect(
    "forgets who asked for more flags when another list comes instead",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.expect(flag(50)).toExist();

        yield* Ref.set(server, "late");

        yield* app.click(more);

        yield* leaveFor("/projects/kiosk/flags?sort=name");

        yield* TestClock.adjust("30 seconds");

        yield* Ref.set(server, "well");

        yield* app.expect(moment).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(100)).toExist();

        yield* app.expect(more).toBeFocused();
      })
  );

  it.effect("searches in all flags, and starts at the first ones again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(more);

      yield* app.type(search, "120");

      yield* app.expect(flag(120)).toExist();

      yield* app.type(search, "flag");

      yield* app.expect(flag(50)).toExist();

      yield* app.expect(flag(51)).toBeAbsent();
    })
  );

  it.effect("does not go into the browser history", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.expect(flag(1)).toExist();

      yield* goToAuditLog(kiosk);

      yield* router.back;

      const saved = yield* savedPage;

      expect(saved).toContain("FlagsPage");

      expect(saved).not.toContain("Flag 1");
    })
  );

  it.effect("is as long as before when a person comes back much later", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.mounted(HtmlMount.OnScreen, true);

      yield* app.expect(flag(100)).toExist();

      yield* goToAuditLog(kiosk);

      yield* app.expect(role("heading", { name: "Audit log" })).toExist();

      yield* TestClock.adjust("10 minutes");

      yield* router.back;

      yield* app.expect(flag(100)).toExist();
    })
  );
});
