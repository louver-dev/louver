import { expect, layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp, openAppIn } from "#test/setup/browser.ts";
import { EndOfList } from "#test/setup/list-stories.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { askTwiceForMore, scrollThrough } from "#test/setup/pages/long-list.ts";

const { role } = HtmlLocator;

const address = "/projects/kiosk/settings?view=sdk-keys";

const keyAt = (number: number) =>
  role("rowheader", { name: new RegExp(`^App ${number}(?!\\d)`, "u") });

const more = button("Show more keys");
const search = role("searchbox", { name: "Search SDK keys" });
const clear = button("Clear the search").pipe(Locator.inside(role("search")));

const withKeys = (size: number) => ({
  isSignedIn: true,
  sdkKeys: Arr.makeBy(size, (index) => ({
    lastCharacters: `Q${Str.padStart(3, "0")(String(index + 1))}`,
    name: NameSchema.make(`App ${index + 1}`),
  })),
});

const many = withKeys(120);

layer(browserAt("/"))("the end of a list of too many SDK keys", (it) => {
  it.effect.each([
    ["en", "This list ends after 50 keys. Search to find the others."],
    [
      "de",
      "Die Liste endet nach 50 Keys. Die übrigen findest du mit der Suche.",
    ],
  ] as const)("says how to find the rest in %s", ([language, text]) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EndOfList, { language, of: "sdkKeys" });

      yield* play.expect(Locator.text(text)).toExist();
    })
  );
});

layer(browserAt(address, withKeys(10)))("a list of ten SDK keys", (it) => {
  it.effect("shows all of them, without a number or a search", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(keyAt(10)).toExist();

      yield* app.expect(heading("SDK keys")).toExist();

      yield* app.expect(search).toBeAbsent();
    })
  );
});

layer(browserAt(`${address}&query=App`, withKeys(10)))(
  "a link to a search in ten SDK keys",
  (it) => {
    it.effect("has the search, also after somebody clears it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(clear);

        yield* app.expect(heading("SDK keys")).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );
  }
);

layer(browserAt(address, withKeys(11)))("a list of eleven SDK keys", (it) => {
  it.effect("has a number and a search", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(heading("SDK keys 11")).toExist();

      yield* app.expect(search).toExist();
    })
  );
});

layer(browserAt(address, many), { buildPerTest: true })(
  "a long list of SDK keys",
  (it) => {
    it.effect("draws the first keys, and more as a person scrolls on", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("table"))
          .toHaveAttribute("aria-rowcount", "121");

        yield* scrollThrough(app, { more, ends: [50, 100, 120], row: keyAt });
      })
    );

    it.effect("goes on with a button, and leads to the next key", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* askTwiceForMore(app, { more, row: keyAt });
      })
    );

    it.effect("finds the key that somebody pastes, and no other one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const calls = yield* ServerCalls;
        const router = yield* Router.Router;

        yield* app.expect(keyAt(1)).toExist();

        yield* Ref.set(calls, []);

        yield* app.type(
          search,
          `louver_server_${Str.takeLeft(secretEnd, 39)}Q117`
        );

        yield* app.expect(keyAt(117)).toExist();

        yield* app.expect(keyAt(1)).toBeAbsent();

        yield* app.expect(Locator.text("1 of 120 keys")).toExist();

        expect(router.location().url).toBe(
          "/projects/kiosk/settings?query=Q117&view=sdk-keys"
        );

        const asked = yield* Ref.get(calls);

        expect(asked).toStrictEqual(["sdkKeys.page"]);
      })
    );

    it.effect("deletes a key that only the search found", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(search, "Q117");

        yield* app.click(button("Delete: App 117"));

        yield* app.expect(Locator.text(/^It ends in Q117\./u)).toExist();

        yield* app.click(button("Delete"));

        yield* app.expect(heading("SDK keys 119")).toBeFocused();

        yield* app.expect(heading("No SDK key found")).toExist();

        yield* app.click(clear);

        yield* app.expect(keyAt(1)).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );

    it.effect("finds the key once the server is back, all by itself", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* app.type(search, "Q117");

        yield* app.expect(keyAt(117)).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(keyAt(117)).toExist();
      })
    );

    it.effect("is as long as before when a person comes back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(more);

        yield* app.expect(keyAt(100)).toExist();

        yield* visitProfile(app);

        yield* app.expect(keyAt(100)).toExist();
      })
    );
  }
);

layer(browserAt(`${address}&query=Q11`, many), { buildPerTest: true })(
  "a link to a search in the SDK keys",
  (it) => {
    it.effect.each([
      ["en", "10 of 120 keys"],
      ["de", "10 von 120 Keys"],
    ] as const)("says how many fit in %s", ([language, count]) =>
      Effect.gen(function* () {
        const app = yield* openAppIn(language);

        yield* app.expect(Locator.text(count)).toExist();

        yield* app.expect(keyAt(110)).toExist();

        yield* app.expect(keyAt(1)).toBeAbsent();
      })
    );
  }
);
