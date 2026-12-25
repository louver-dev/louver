import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { savedByJonas, untouched } from "../../setup/flag-configs.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  flagPage,
  goToHistory,
  withNewCheckout,
} from "../../setup/new-checkout.ts";
import { flagOf, serves } from "../../setup/overview.ts";

const { role } = HtmlLocator;

layer(browserAt(flagPage, withNewCheckout))("the history of a flag", (it) => {
  it.effect("loads when the person tries again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const tryAgain = role("button", { name: "Try again" });

      yield* Ref.set(mood, "gone");

      yield* goToHistory;

      yield* app.expect(tryAgain).toExist();

      yield* Ref.set(mood, "well");

      yield* app.click(tryAgain);

      yield* eventually(
        app.expect(role("region", { name: "History" })).toExist()
      );
    })
  );
});

const versions = savedByJonas(Arr.makeBy(25, () => untouched));

const longHistory = browserAt(`${flagPage}?view=history`, {
  ...withNewCheckout,
  flags: [flagOf(1, { environments: [serves({ revision: versions.length })] })],
  revisions: versions,
});

layer(longHistory, { buildPerTest: true })("a long history", (it) => {
  it.effect("leads on to the older versions when the button goes away", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const showOlder = role("button", { name: "Show older ones" });

      yield* eventually(app.expect(showOlder).toExist());

      yield* app.click(showOlder);

      yield* eventually(app.expect(showOlder).toBeAbsent());

      yield* app.expect(role("heading", { name: "Version 6" })).toBeFocused();
    })
  );
});
