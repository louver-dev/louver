import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";

const search = HtmlLocator.role("combobox", { name: "Go to a flag" });

const reasons = [
  ["broken", "An error happened on the server. It is not your fault."],
  ["missing", "The search finds flags once this project has an environment."],
] as const;

describe.each(reasons)("the search with %s environments", (state, reason) => {
  const page = browserAt("/projects/kiosk/segments", {
    environmentsAre: state,
    isSignedIn: true,
  });

  layer(page)((it) => {
    it.effect("says why it finds nothing", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(search);

        yield* app.type(search, "check");

        yield* app.expect(Locator.text(reason)).toExist();
      })
    );
  });
});

const page = browserAt("/projects/kiosk/segments", {
  flags: [],
  isSignedIn: true,
});

layer(page)("the search with an answer to an earlier text", (it) => {
  it.effect("says that it loads until it knows whether a flag matches", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(search);

      yield* app.type(search, "check");

      yield* app.expect(Locator.text("No flag fits “check”.")).toExist();

      yield* Ref.set(mood, "late");

      yield* app.type(search, "dark");

      yield* app.expect(Locator.text("Loading")).toExist();
    })
  );
});
