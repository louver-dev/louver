import { expect, layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { flagOf } from "../../setup/overview.ts";

const flags = Arr.append(
  Arr.makeBy(8, (index) => flagOf(index + 1)),
  flagOf(9, { name: NameSchema.make("New checkout") })
);

const { role } = HtmlLocator;
const search = role("combobox", { name: "Go to a flag" });

const segments = browserAt("/projects/kiosk/segments", {
  flags,
  isSignedIn: true,
});

layer(segments, { buildPerTest: true })("the search beside a page", (it) => {
  it.effect("leads to the best flag", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* app.type(search, "check");

      yield* app.keydown(search, "Enter");

      expect(router.location().url).toBe("/projects/kiosk/flags/flag-9");

      yield* app.expect(role("heading", { name: "New checkout" })).toExist();

      yield* app.expect(Locator.attr("aria-busy", "true")).toBeAbsent();
    })
  );

  it.effect("leads to all results in the list", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(search);

      yield* app.type(search, "flag");

      yield* app.click(
        role("option", { name: "Show all 9 results in the list" })
      );

      expect(router.location().url).toBe("/projects/kiosk/flags?query=flag");

      yield* app.expect(search).toBeAbsent();
    })
  );
});
