import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { ServerCalls } from "#test/setup/louver/server-mood.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { lists } from "#test/setup/pages/long-list.ts";

const { role } = HtmlLocator;

const { address, row: keyAt, withRows } = lists.sdkKeys;
const search = role("searchbox", { name: "Search SDK keys" });
const clear = button("Clear the search").pipe(Locator.inside(role("search")));

layer(browserAt(address, withRows(120)), { buildPerTest: true })(
  "a long list of SDK keys",
  (it) => {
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
  }
);
