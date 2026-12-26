import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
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

  it.effect("does not exist when the person goes back to its page", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(role("button", { name: "Delete" }));

      yield* app.type(key, "flag-1");

      yield* app.submit(key);

      yield* eventually(app.expect(Locator.text("No flag yet")).toExist());

      yield* router.back;

      yield* app
        .expect(role("heading", { name: "This flag does not exist" }))
        .toExist();

      yield* app.expect(role("dialog")).toBeAbsent();
    })
  );
});

const forAdmins = { ...withNewCheckout, isForAdmins: true };

layer(browserAt(flagPage, { ...forAdmins, user: jonas }))(
  "a flag that only admins delete",
  (it) => {
    it.effect("has no button for it for an editor", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(role("button", { name: "Edit details" })).toExist();

        yield* app.expect(role("button", { name: "Delete" })).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flagPage, forAdmins))(
  "a flag that somebody deletes just after they lost their role",
  (it) => {
    it.effect("stays, and the dialog says why", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("button", { name: "Delete" }));

        yield* app.type(key, "flag-1");

        yield* app.submit(key);

        yield* eventually(
          app
            .expect(role("alert").pipe(Locator.inside(role("dialog"))))
            .toHaveText(/Only admins can delete .* in Production\./u)
        );
      })
    );
  }
);
