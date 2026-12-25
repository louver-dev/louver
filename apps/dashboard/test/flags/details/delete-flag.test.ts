import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { jonas } from "../../setup/kiosk.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const key = label("Enter flag-1 to delete it");

layer(browserAt(`${flagPage}?env=staging`, withNewCheckout), {
  buildPerTest: true,
})("a flag to delete", (it) => {
  it.effect("goes away after the person entered its key", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Delete" }));

      yield* app
        .expect(Locator.text("It is on right now in Production."))
        .toExist();

      yield* app.type(key, "New checkout");

      yield* app.submit(key);

      yield* app
        .expect(Locator.text("This is not the key of the flag."))
        .toExist();

      yield* app.type(key, "flag-1");

      yield* app.submit(key);

      yield* eventually(app.expect(Locator.text("No flag yet")).toExist());

      yield* app.expect(role("dialog")).toBeAbsent();
    })
  );
});

const forAdmins = { ...withNewCheckout, isForAdmins: true, user: jonas };

layer(browserAt(flagPage, forAdmins))(
  "a flag that only admins delete",
  (it) => {
    it.effect("says so instead of asking for the key", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("button", { name: "Delete" }));

        yield* app
          .expect(role("dialog"))
          .toHaveText(/Only admins can delete .* in Production\./u);

        yield* app.expect(key).toBeAbsent();

        yield* app.expect(role("button", { name: "Delete flag" })).toBeAbsent();
      })
    );
  }
);
