import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import {
  flagPage,
  goToHistory,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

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
