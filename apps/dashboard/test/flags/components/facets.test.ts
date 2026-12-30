import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp, openAppIn } from "../../setup/browser.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerCalls, ServerMood } from "../../setup/louver/server-mood.ts";
import { english, german } from "../../setup/translators.ts";

const { role } = HtmlLocator;

const flags = Arr.makeBy(130, (index) =>
  flagOf(index + 1, { tags: [`Tag ${index + 1}`] })
);

const tagMenu = Locator.inside(
  role("group", { name: "Filter" }),
  role("button", { name: "Tag" })
);

const manyTags = browserAt("/projects/kiosk/flags", {
  flags,
  isSignedIn: true,
});

layer(manyTags, { buildPerTest: true })(
  "a filter with more options than the page has",
  (it) => {
    it.effect.each([
      ["a menu", 30, "en", english],
      ["a menu", 30, "de", german],
      ["the sheet for a phone", 110, "en", english],
      ["the sheet for a phone", 110, "de", german],
    ] as const)(
      "leads to all of them through a search in %s, where %s are missing, in %s",
      ([place, count, language, i18n]) =>
        Effect.gen(function* () {
          const app = yield* openAppIn(language);
          const server = yield* ServerMood;
          const name = i18n.text("flags.column.tag");

          const search = role("searchbox", {
            name: i18n.text("flags.filter.search", { name }),
          });

          yield* app.click(
            place === "a menu"
              ? Locator.inside(
                  role("group", { name: i18n.text("flags.filter.open") }),
                  role("button", { name })
                )
              : role("button", { name: i18n.text("flags.filter.open") })
          );

          yield* app
            .expect(role("checkbox", { name: "Tag 125 1" }))
            .toBeAbsent();

          yield* app
            .expect(Locator.text(i18n.text("flags.filter.more", { count })))
            .toExist();

          yield* app.type(search, "tag");

          yield* app
            .expect(
              Locator.text(i18n.text("flags.filter.moreLetters", { count: 30 }))
            )
            .toExist();

          yield* app.type(search, "tag 125");

          yield* app.expect(role("checkbox", { name: "Tag 125 1" })).toExist();

          yield* Ref.set(server, "gone");

          yield* app.type(search, "tag 126");

          yield* app
            .expect(Locator.text(i18n.text("connection.cannotSearch")))
            .toExist();
        })
    );

    it.effect(
      "does not say that there is nothing while it still searches",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const server = yield* ServerMood;

          yield* app.click(tagMenu);

          yield* Ref.set(server, "late");

          yield* app.type(role("searchbox", { name: "Search Tag" }), "tag 125");

          yield* app.expect(Locator.text("Nothing found")).toBeAbsent();

          yield* app.expect(Locator.text("Loading")).toExist();

          yield* lateAnswer;

          yield* app.expect(role("checkbox", { name: "Tag 125 1" })).toExist();
        })
    );

    it.effect("searches again by itself once the server is back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;

        yield* app.click(tagMenu);

        yield* Ref.set(server, "gone");

        yield* app.type(role("searchbox", { name: "Search Tag" }), "tag 125");

        yield* app
          .expect(Locator.text(english.text("connection.cannotSearch")))
          .toExist();

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("2 seconds");

        yield* app.expect(role("checkbox", { name: "Tag 125 1" })).toExist();
      })
    );

    it.effect("stops when the server refuses the search", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;
        const server = yield* ServerMood;

        yield* app.click(tagMenu);

        yield* Ref.set(server, "forgetful");

        yield* app.type(role("searchbox", { name: "Search Tag" }), "tag 125");

        yield* TestClock.adjust("5 minutes");

        const asked = yield* Ref.get(calls);

        expect(
          Arr.filter(asked, (call) => call === "flags.filterOptions")
        ).toHaveLength(2);

        yield* app.expect(role("button", { name: "Sign in" })).toExist();
      })
    );

    it.effect("searches for a text that is longer than the server takes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(tagMenu);

        yield* app.type(
          role("searchbox", { name: "Search Tag" }),
          Str.repeat("tag ", 400)
        );

        yield* app.expect(role("checkbox", { name: "Tag 77 1" })).toExist();
      })
    );
  }
);

const mostTags = `/projects/kiosk/flags?${Arr.join(
  Arr.makeBy(100, (index) => `tag=Tag%20${index + 1}`),
  "&"
)}`;

layer(browserAt(mostTags, { flags, isSignedIn: true }))(
  "a filter with as many values as the server takes",
  (it) => {
    it.effect("stays as it is when the person picks another value", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const another = role("checkbox", { name: "Tag 125 1" });

        yield* app.click(
          Locator.inside(
            role("group", { name: "Filter" }),
            role("button", { name: /^Tag/u })
          )
        );

        yield* app.type(role("searchbox", { name: "Search Tag" }), "tag 125");

        yield* app.click(another);

        yield* app.expect(role("table")).toExist();

        yield* app.expect(another).toBeChecked(false);

        expect(Arr.length(Str.split("tag=")(router.location().url))).toBe(101);

        expect(router.location().url).not.toContain("125");
      })
    );
  }
);
