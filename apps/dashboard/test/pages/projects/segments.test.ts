import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving } from "#test/setup/away.ts";
import { addKeys, browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { mira } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, cell, heading } from "#test/setup/pages/by-name.ts";
import { createItem } from "#test/setup/pages/details-form.ts";
import {
  deleteBeta,
  goToBeta,
  renameBeta,
  replaceBeta,
  saveBeta,
} from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const search = role("searchbox", { name: "Search segments" });
const list = "/projects/kiosk/segments";
const signedIn = { isSignedIn: true };

layer(browserAt(list, signedIn), { buildPerTest: true })(
  "the list of the segments",
  (it) => {
    it.effect(
      "says who is in a segment in the environment of the address",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(cell("1 included, 1 rule")).toExist();
        })
    );

    it.effect("shows by itself what somebody else changes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveBeta({ excluded: [], included: [], rules: [] });

        yield* renameBeta("Night owls");

        yield* app.expect(role("link", { name: "Night owls" })).toExist();

        yield* app.expect(cell("empty")).toExist();
      })
    );

    it.effect("finds segments, and shows all of them again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(search, "staff");

        yield* app.expect(heading("No segment found")).toExist();

        yield* app.click(
          button("Clear the search").pipe(Locator.inside(role("search")))
        );

        yield* app.expect(role("link", { name: "Beta testers" })).toExist();

        yield* app.expect(search).toBeFocused();
      })
    );

    it.effect("creates a segment whose key is new, and opens its page", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createItem(app, "segment", "Beta");

        yield* app.expect(Locator.text(/already has this key/u)).toExist();

        yield* app.type(label("Name"), "Staff");

        yield* app.submit(label("Name"));

        yield* app.expect(heading("Staff")).toExist();

        yield* app.expect(heading("Who belongs to the segment")).toExist();
      })
    );

    it.effect("has a free form after a person left it during a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New segment"));

        yield* app.type(label("Name"), "Night owls");

        yield* leaveWhileSaving(app, ["Create segment", "Cancel"]);

        yield* app.click(button("New segment"));

        yield* app
          .expect(button("Create segment"))
          .toHaveAttribute("aria-disabled", false);
      })
    );
  }
);

layer(browserAt(`${list}?env=staging`, signedIn))(
  "the list of the segments in another environment",
  (it) => {
    it.effect("has the numbers of that environment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(cell("empty")).toExist();
      })
    );
  }
);

layer(browserAt(`${list}?query=beta`, signedIn))(
  "the way back from a segment",
  (it) => {
    it.effect("leads to the list with its search", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* goToBeta();

        yield* app
          .expect(
            role("link", { name: "Segments" }).pipe(
              Locator.inside(role("main"))
            )
          )
          .toHaveAttribute("href", `${list}?query=beta`);
      })
    );
  }
);

const reader = { ...signedIn, user: mira, withoutSegments: true };

layer(browserAt(list, reader))("a project without segments", (it) => {
  it.effect("does not offer a new one to people who can only read", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(heading("No segment yet")).toExist();

      yield* app.expect(button("New segment")).toBeAbsent();

      yield* app.expect(Locator.text(/You can only read/u)).toExist();
    })
  );
});

const members = heading("Who belongs to the segment");

const empty = { isSignedIn: true, withoutSegments: true };

layer(browserAt(list, empty), { buildPerTest: true })(
  "the first segment of a project",
  (it) => {
    it.effect("opens after a person created it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createItem(app, "segment", "Staff");

        yield* app.expect(members).toExist();
      })
    );
  }
);

const page = `${list}/beta`;

layer(browserAt(list, withNewCheckout))(
  "the list of the segments on a page without a live connection",
  (it) => {
    it.effect("does not have a segment that the person has just deleted", () =>
      Effect.gen(function* () {
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "deaf");

        const app = yield* openApp;

        yield* goToBeta();

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app.expect(heading("No segment yet")).toExist();

        yield* app.expect(role("link", { name: "Beta testers" })).toBeAbsent();
      })
    );
  }
);

const problem = role("alert").pipe(Locator.inside(role("alertdialog")));

layer(browserAt(page, { ...withNewCheckout, isForAdmins: true }))(
  "a segment that somebody deletes just after they lost their role",
  (it) => {
    it.effect("stays, and the dialog says why", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app
          .expect(problem)
          .toHaveText(/Only admins can delete .* in Production\./u);
      })
    );
  }
);

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "a segment to delete",
  (it) => {
    it.effect("gives way to the list, and Back finds no segment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app.expect(heading("No segment yet")).toExist();

        yield* router.back;

        yield* app.expect(heading("This segment does not exist")).toExist();

        yield* app.expect(role("alertdialog")).toBeAbsent();
      })
    );

    it.effect(
      "says that changes cannot be saved after somebody deletes it",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* addKeys(app, "ann");

          yield* deleteBeta;

          yield* app
            .expect(Locator.text(/You cannot save your changes/u))
            .toExist();
        })
    );

    it.effect("says the same about keys that the person did not add", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Add keys"));

        yield* app.type(HtmlLocator.label("Keys"), "ann");

        yield* deleteBeta;

        yield* app
          .expect(Locator.text(/You cannot save your changes/u))
          .toExist();
      })
    );

    it.effect("is still the same after another one got its key", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* replaceBeta;

        yield* comeBack;

        yield* app.expect(heading("Night owls")).toExist();

        yield* app.click(button("Delete segment"));

        yield* app.expect(role("alertdialog")).toBeAbsent();

        yield* app.expect(heading("Night owls")).toExist();
      })
    );
  }
);

const deleteAndReplace = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  lost?: { readonly isLost: boolean }
) {
  yield* app.click(button("Delete"));

  yield* closeEarly(app, button("Delete segment"), lost);

  yield* replaceBeta;

  yield* comeBack;

  yield* app.expect(heading("Night owls")).toExist();
});

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "a segment that another one replaced before the late answer to its delete",
  (it) => {
    it.effect(
      "leaves the page, the draft and the question of the other one",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* deleteAndReplace(app);

          yield* addKeys(app, "ann");

          yield* app.click(button("Delete"));

          yield* lateAnswer;

          yield* app
            .expect(role("alertdialog", { name: "Delete Night owls?" }))
            .toExist();

          yield* app.click(button("Cancel"));

          yield* app.expect(button("Review change")).toExist();
        })
    );

    it.effect("does not say in the other question that it failed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* deleteAndReplace(app, { isLost: true });

        yield* app.click(button("Delete"));

        yield* lateAnswer;

        yield* app.expect(problem).toHaveText("");
      })
    );
  }
);
