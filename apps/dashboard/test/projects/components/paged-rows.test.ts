import { describe, expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp, openAppIn } from "#test/setup/browser.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import {
  askTwiceForMore,
  expectEnd,
  lists,
  scrollThrough,
} from "#test/setup/pages/long-list.ts";
import type { ListStory } from "#test/setup/pages/long-list.ts";
import { english } from "#test/setup/translators.ts";

import { shortLists } from "./short-lists.ts";

const { role } = HtmlLocator;

const languages = ["en", "de"] as const;
const waiting = Locator.attr("aria-busy", "true");
const notice = Locator.text(english.text("connection.cannotSearch"));

const wordOf = ({ query }: ListStory) => /^[a-z]+/iu.exec(query)?.[0] ?? "";

describe.each(Record.toEntries(lists))("the list of %s", (name, list) => {
  const { headings, row, titleOfNone, withRows } = list;
  const { address, counted, first } = list.link;
  const more = button(list.more.en);
  const search = role("searchbox", { name: list.search });

  const clear = button("Clear the search").pipe(
    Locator.inside(role("search", { name: list.search }))
  );

  const many = withRows(120);

  layer(browserAt("/"))("too many rows", (it) => {
    it.effect.each(languages)(
      "end with how to find the rest in %s",
      (language) =>
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(EndOfList, { language, of: name });

          yield* play.expect(Locator.text(list.end[language])).toExist();

          yield* play.expect(button(list.more[language])).toBeAbsent();
        })
    );
  });

  layer(browserAt(list.address, many), { buildPerTest: true })(
    "120 rows",
    (it) => {
      it.effect(
        "say how many the table has, and come as a person scrolls on",
        () =>
          Effect.gen(function* () {
            const app = yield* openApp;

            yield* app
              .expect(role("table", { name: headings.all }))
              .toHaveAttribute("aria-rowcount", "121");

            yield* scrollThrough(app, { more, row, ends: [50, 100, 120] });
          })
      );

      it.effect("go on with a button, and lead the keyboard to the next", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* askTwiceForMore(app, { more, row });
        })
      );

      it.effect("lead the keyboard on once when the button goes away", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.focus(more);

          yield* app.mounted(HtmlMount.OnScreen, true);

          yield* app.expect(more).toBeFocused();

          yield* app.mounted(HtmlMount.OnScreen, true);

          yield* app.expect(more).toBeAbsent();

          yield* app.expect(row(101)).toBeFocused();

          yield* app.focus(search);

          yield* app.type(search, wordOf(list));

          yield* app.expect(more).toExist();

          yield* app.mounted(HtmlMount.OnScreen, true);

          yield* app.mounted(HtmlMount.OnScreen, true);

          yield* app.expect(more).toBeAbsent();

          yield* app.expect(search).toBeFocused();
        })
      );

      it.effect("are as many as before when a person comes back later", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* app.click(more);

          yield* expectEnd(app, row, 100);

          yield* leaveFor("/profile");

          yield* TestClock.adjust("10 minutes");

          yield* router.back;

          yield* expectEnd(app, row, 100);
        })
      );
    }
  );

  layer(browserAt(list.address, many), { buildPerTest: true })(
    "the search",
    (it) => {
      it.effect("finds a row that is not there yet, and stays", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* app.type(search, list.query);

          yield* app.expect(row(117)).toExist();

          yield* app.expect(row(3)).toBeAbsent();

          expect(router.location().url).toBe(list.found);

          yield* visitProfile(app);

          yield* app.expect(row(117)).toExist();

          yield* app.expect(search).toHaveValue(list.query);
        })
      );

      it.effect("asks the server once for each text", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const calls = yield* ServerCalls;

          yield* app.expect(row(3)).toExist();

          yield* Ref.set(calls, []);

          yield* app.type(search, list.query);

          yield* app.expect(row(117)).toExist();

          const asked = yield* Ref.get(calls);

          expect(asked).toStrictEqual([list.call]);
        })
      );

      it.effect("says that nothing fits, and shows every row again", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.type(search, "nowhere");

          yield* app.expect(heading(headings.none)).toExist();

          yield* app.expect(heading(headings.all))[titleOfNone]();

          yield* app.click(clear);

          yield* app.expect(row(3)).toExist();

          yield* app.expect(search).toBeFocused();
        })
      );

      it.effect("keeps the rows until the server is back", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.expect(row(3)).toExist();

          yield* Ref.set(mood, "gone");

          yield* app.type(search, list.query);

          yield* app.expect(notice).toExist();

          yield* app.expect(row(3).pipe(Locator.inside(waiting))).toExist();

          yield* app.expect(row(117)).toBeAbsent();

          yield* Ref.set(mood, "well");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(row(117)).toExist();

          yield* app.expect(row(3)).toBeAbsent();

          yield* app.expect(notice).toBeAbsent();
        })
      );
    }
  );

  layer(browserAt(address, many), { buildPerTest: true })(
    "a link to a search",
    (it) => {
      it.effect.each(languages)("says how many fit in %s", (language) =>
        Effect.gen(function* () {
          const app = yield* openAppIn(language);

          yield* app.expect(Locator.text(counted[language])).toExist();
        })
      );

      it.effect("shows what fits, below the title of the whole list", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(heading(headings.all)).toExist();

          yield* app.expect(row(first)).toExist();

          yield* app.expect(row(first + 27)).toExist();

          yield* app.expect(row(first + 1)).toBeAbsent();
        })
      );
    }
  );

  layer(browserAt(address, withRows(10)))(
    "a link to a search in ten rows",
    (it) => {
      it.effect("has the search, also after somebody clears it", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(row(first)).toExist();

          yield* app.expect(row(first + 1)).toBeAbsent();

          yield* app.click(clear);

          yield* app.expect(row(first + 1)).toExist();

          yield* app.expect(search).toBeFocused();
        })
      );
    }
  );
});

describe.each(shortLists)(
  "the list of $name",
  ({ address, count, search, start }) => {
    layer(browserAt(address, start))("one row", (it) => {
      it.effect("has a search, and says that it is one", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(search).toExist();

          yield* app.expect(count).toExist();
        })
      );
    });
  }
);

const emptyLists = Arr.flatMap(shortLists, ({ empty, ...list }) =>
  empty === undefined ? [] : [{ ...list, ...empty }]
);

describe.each(emptyLists)(
  "the list of $name",
  ({ address, search, start, text }) => {
    layer(browserAt(address, start))("no row", (it) => {
      it.effect("has a text, and no search", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(text).toExist();

          yield* app.expect(search).toBeAbsent();
        })
      );
    });
  }
);
