import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { jonas } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import {
  flagPage,
  replaceNewCheckout,
  withNewCheckout,
} from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const key = label("Enter flag-1 to delete it");

layer(browserAt(`${flagPage}?env=staging`, withNewCheckout), {
  buildPerTest: true,
})("a flag to delete", (it) => {
  it.effect(
    "goes away after the person entered its key, also for the way back",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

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

        yield* app.expect(Locator.text("No flag yet")).toExist();

        yield* app.expect(role("dialog")).toBeAbsent();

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

        yield* app
          .expect(role("alert").pipe(Locator.inside(role("dialog"))))
          .toHaveText(/Only admins can delete .* in Production\./u);
      })
    );
  }
);

const flagSwitch = role("switch", { name: "The flag is on" });
const confirm = role("button", { name: "Delete flag" });

const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

const deleteEarly = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  lost?: { readonly isLost: boolean }
) {
  yield* app.click(role("button", { name: "Delete" }));

  yield* app.type(key, "flag-1");

  yield* closeEarly(app, confirm, lost);
});

layer(browserAt(flagPage, withNewCheckout))(
  "a flag whose delete got lost after the person closed the question",
  (it) => {
    it.effect("stays, and the page says that something is wrong", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* deleteEarly(app, { isLost: true });

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();
      })
    );
  }
);

const deleteAndReplace = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  lost?: { readonly isLost: boolean }
) {
  yield* deleteEarly(app, lost);

  yield* replaceNewCheckout;

  yield* app.expect(role("heading", { name: "Night checkout" })).toExist();
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "a flag that another one replaced before the late answer to its delete",
  (it) => {
    it.effect(
      "leaves the page, the draft and the dialog of the other one",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* deleteAndReplace(app);

          yield* app.click(flagSwitch);

          yield* app.click(role("button", { name: "Delete" }));

          yield* lateAnswer;

          yield* app
            .expect(role("dialog", { name: "Delete Night checkout?" }))
            .toExist();

          yield* app.click(role("button", { name: "Cancel" }));

          yield* app
            .expect(role("button", { name: "Review change" }))
            .toExist();
        })
    );

    it.effect("says on the page that it failed, not in the other dialog", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* deleteAndReplace(app, { isLost: true });

        yield* app.click(role("button", { name: "Delete" }));

        yield* lateAnswer;

        yield* app
          .expect(role("alert").pipe(Locator.inside(role("dialog"))))
          .toHaveText("");

        yield* app.expect(unsaved).toExist();
      })
    );
  }
);
