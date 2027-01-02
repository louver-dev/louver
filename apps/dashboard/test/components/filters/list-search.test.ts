import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { newSecret, withAccess } from "#test/setup/louver/access.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { search as jumpSearch } from "#test/setup/pages/flag-search.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import { inUseByMany, uses, usesPart } from "#test/setup/pages/uses-part.ts";

const tagFilter = HtmlLocator.role("button", { name: "Tag" }).pipe(
  Locator.inside(HtmlLocator.role("group", { name: "Filter" }))
);

const sampleKey = `louver_server_${secretEnd}`;

layer(browserAt("/projects/kiosk/flags", inUseByMany), { buildPerTest: true })(
  "a key that somebody pastes into the search of a list",
  (it) => {
    it.effect("does not get into the address", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const search = HtmlLocator.role("searchbox", { name: "Search flags" });

        yield* app.type(search, sampleKey);

        yield* app.expect(search).toHaveValue("Zm4Q");

        expect(router.location().url).toBe("/projects/kiosk/flags?query=Zm4Q");
      })
    );
  }
);

layer(browserAt(uses, inUseByMany), { buildPerTest: true })(
  "a key that somebody pastes into the search of the flags that use a segment",
  (it) => {
    it.effect("does not get into the address", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.type(usesPart.search, sampleKey);

        yield* app.expect(usesPart.search).toHaveValue("Zm4Q");

        expect(router.location().url).toBe(
          "/projects/kiosk/segments/beta?flags=Zm4Q&view=uses"
        );
      })
    );
  }
);

for (const kind of ["assistants", "tokens"] as const) {
  layer(browserAt("/assistants", withAccess({ assistants: 11, tokens: 11 })))(
    `a token that somebody pastes into the search for ${kind}`,
    (it) => {
      it.effect("does not get into the address", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          const search = HtmlLocator.role("searchbox", {
            name: lists[kind].search,
          });

          yield* app.type(search, newSecret);

          yield* app.expect(search).toHaveValue("Zm4Q");

          expect(router.location().url).toBe(`/assistants?${kind}=Zm4Q`);
        })
      );
    }
  );
}

layer(browserAt("/projects/kiosk/audit-log", inUseByMany), {
  buildPerTest: true,
})("a key that somebody pastes over a text in the search for a flag", (it) => {
  it.effect("does not get into the address of all results", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* app.click(jumpSearch);

      yield* app.type(jumpSearch, "flag");

      yield* Ref.set(mood, "late");

      yield* app.type(jumpSearch, sampleKey);

      yield* app.click(HtmlLocator.role("option", { name: /^Show all/u }));

      expect(router.location().url).toBe("/projects/kiosk/flags?query=Zm4Q");
    })
  );
});

layer(
  browserAt("/projects/kiosk/flags", {
    flags: [flagOf(1, { tags: ["louver_client_ShopOnTheMainStreets"] })],
    isSignedIn: true,
  })
)("a tag that looks like a part of a key", (it) => {
  it.effect("filters the list", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(tagFilter);

      yield* app.click(HtmlLocator.role("checkbox", { name: /ShopOn/u }));

      yield* app.expect(HtmlLocator.role("link", { name: "Flag 1" })).toExist();

      expect(router.location().url).toBe(
        "/projects/kiosk/flags?tag=louver_client_ShopOnTheMainStreets"
      );
    })
  );
});
