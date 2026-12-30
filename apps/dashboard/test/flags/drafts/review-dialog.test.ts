import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { role } = HtmlLocator;

const review = role("button", { name: "Review change" });
const dialog = role("dialog", { name: "Save in Production?" });

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the review of a draft",
  (it) => {
    it.effect("is closed after Back, and the draft is still there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* app.click(review);

        yield* app.expect(dialog).toExist();

        yield* visitProfile(app);

        yield* app.expect(review).toExist();

        yield* app.expect(dialog).toBeAbsent();
      })
    );
  }
);
