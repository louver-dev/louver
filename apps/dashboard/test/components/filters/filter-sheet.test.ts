import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";

const { role } = HtmlLocator;
const search = role("searchbox", { name: "Search Tag" });

const fewTags = browserAt("/projects/kiosk/flags", {
  flags: Arr.makeBy(21, (index) =>
    flagOf(index + 1, { tags: [`Tag ${index + 1}`] })
  ),
  isSignedIn: true,
});

layer(fewTags)("a sheet with more options than the page has", (it) => {
  it.effect("has the search above the options that it finds", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Filter" }));

      const [first] = app.root.all(
        Locator.inside(role("group", { name: "Tag" }), Locator.tag("input"))
      );

      expect(first).toBe(app.root.get(search));
    })
  );
});

layer(fewTags)("a sheet whose last missing option is picked", (it) => {
  it.effect("keeps the text that it searches for, and can empty it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const first = role("checkbox", { name: "Tag 1 1" });

      yield* app.click(role("button", { name: "Filter" }));

      yield* app.type(search, "tag 21");

      yield* app.click(role("checkbox", { name: "Tag 21 1" }));

      yield* app.expect(first).toBeAbsent();

      yield* app.expect(search).toHaveValue("tag 21");

      yield* app.type(search, "");

      yield* app.expect(first).toExist();

      yield* app.expect(search).toExist();
    })
  );
});
