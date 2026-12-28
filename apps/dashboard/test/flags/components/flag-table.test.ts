import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { flagOf, serves } from "../../setup/overview.ts";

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

        yield* app.expect(flag(40)).toExist();

        yield* app.expect(flag(41)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(100)).toExist();

        yield* app.expect(flag(101)).toBeAbsent();

        yield* app.mounted(HtmlMount.OnScreen, true);

        yield* app.expect(flag(160)).toExist();

        yield* app.expect(flag(161)).toBeAbsent();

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

        yield* app.expect(flag(41)).toBeFocused();

        yield* app.click(more);

        yield* app.click(more);

        yield* app.expect(flag(161)).toBeFocused();
      })
  );

  it.effect("searches in all flags, and starts at the first ones again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(more);

      yield* app.type(search, "120");

      yield* app.expect(flag(120)).toExist();

      yield* app.type(search, "flag");

      yield* app.expect(flag(40)).toExist();

      yield* app.expect(flag(41)).toBeAbsent();
    })
  );
});
