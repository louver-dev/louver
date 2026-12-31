import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp, openAppIn } from "#test/setup/browser.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import { english, german } from "#test/setup/translators.ts";

const { role } = HtmlLocator;

const list = "/projects/kiosk/flags";
const checkout = role("link", { name: "New checkout" });
const applePay = role("link", { name: "Apple Pay" });
const search = role("searchbox", { name: "Search flags" });

const flags = [
  flagOf(1, { name: NameSchema.make("New checkout") }),
  flagOf(2, { name: NameSchema.make("Apple Pay") }),
];

const page = browserAt(list, { flags, isSignedIn: true });

layer(page, { buildPerTest: true })("a search without a connection", (it) => {
  it.effect.each([
    ["en", english],
    ["de", german],
  ] as const)(
    "keeps the list and the text, says so, and goes on by itself in %s",
    ([language, i18n]) =>
      Effect.gen(function* () {
        const app = yield* openAppIn(language);
        const server = yield* ServerMood;
        const notice = Locator.text(i18n.text("connection.cannotSearch"));
        const input = role("searchbox", { name: i18n.text("flags.search") });

        yield* app.expect(checkout).toExist();

        yield* Ref.set(server, "gone");

        yield* app.type(input, "apple");

        yield* app.expect(notice).toExist();

        yield* app.expect(checkout).toExist();

        yield* app.expect(input).toHaveValue("apple");

        yield* Ref.set(server, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(checkout).toBeAbsent();

        yield* app.expect(applePay).toExist();

        yield* app.expect(input).toHaveValue("apple");

        yield* app.expect(notice).toBeAbsent();
      })
  );
});

const enterWhile = Effect.fnUntraced(function* (mood: Mood) {
  const app = yield* openApp;
  const server = yield* ServerMood;

  yield* app.expect(checkout).toExist();

  yield* Ref.set(server, mood);

  yield* app.type(search, "apple");

  yield* app.submit(search);

  return app;
});

layer(page, { buildPerTest: true })("Enter in the search", (it) => {
  it.effect("waits for the flags that fit the text", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;

      yield* enterWhile("late");

      expect(router.location().url).toBe(`${list}?query=apple`);

      yield* TestClock.adjust("11 seconds");

      expect(router.location().url).toBe(`${list}/flag-2`);
    })
  );

  it.effect("opens nothing after the search failed", () =>
    Effect.gen(function* () {
      const app = yield* enterWhile("fading");
      const router = yield* Router.Router;
      const server = yield* ServerMood;

      yield* TestClock.adjust("11 seconds");

      yield* Ref.set(server, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(applePay).toExist();

      expect(router.location().url).toBe(`${list}?query=apple`);
    })
  );
});
