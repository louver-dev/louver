import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving } from "../../setup/away.ts";
import { browserAt, comeBack, openApp } from "../../setup/browser.ts";
import { mira, staging } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { withNewCheckout } from "../../setup/new-checkout.ts";
import { flagOf } from "../../setup/overview.ts";
import {
  goToBeta,
  renameBeta,
  replaceBeta,
  saveBeta,
} from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const heading = (name: string) => role("heading", { name });
const search = label("Search segments");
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

          yield* app
            .expect(role("cell", { name: "1 included, 1 rule" }))
            .toExist();
        })
    );

    it.effect("shows by itself what somebody else changes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveBeta({ excluded: [], included: [], rules: [] });

        yield* renameBeta("Night owls");

        yield* app.expect(role("link", { name: "Night owls" })).toExist();

        yield* app.expect(role("cell", { name: "empty" })).toExist();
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

        yield* app.click(button("New segment"));

        yield* app.type(label("Name"), "Beta");

        yield* app.submit(label("Name"));

        yield* app
          .expect(Locator.text("Another segment already has this key."))
          .toExist();

        yield* app.type(label("Name"), "Staff");

        yield* app.submit(label("Name"));

        yield* app.expect(heading("Staff")).toExist();

        yield* app.expect(heading("Who belongs to the segment")).toExist();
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

        yield* app.expect(role("cell", { name: "empty" })).toExist();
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

      yield* app
        .expect(Locator.text("You can only read", { exact: false }))
        .toExist();
    })
  );
});

const connectionLost = Locator.text("Connection lost.", { exact: false });
const members = role("heading", { name: "Who belongs to the segment" });

const createStaff = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(button("New segment"));

  yield* app.type(label("Name"), "Staff");

  yield* app.submit(label("Name"));
});

const empty = { isSignedIn: true, withoutSegments: true };

layer(browserAt(list, empty), { buildPerTest: true })(
  "the first segment of a project",
  (it) => {
    it.effect("opens after a person created it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* createStaff(app);

        yield* app.expect(members).toExist();
      })
    );

    it.effect("opens as soon as a lost connection is there again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "deaf");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(connectionLost).toExist();

        yield* createStaff(app);

        yield* app.expect(members).toBeAbsent();

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("1 minute");

        yield* app.expect(members).toExist();

        yield* app.expect(connectionLost).toBeAbsent();
      })
    );
  }
);

const page = `${list}/beta`;
const forAdmins = { ...withNewCheckout, isForAdmins: true };

layer(browserAt(page, forAdmins))(
  "a segment that somebody deletes just after they lost their role",
  (it) => {
    it.effect("stays, and the dialog says why", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app
          .expect(role("alert").pipe(Locator.inside(role("alertdialog"))))
          .toHaveText(/Only admins can delete .* in Production\./u);
      })
    );
  }
);

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "a segment to delete",
  (it) => {
    it.effect("goes away, and the list shows instead", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app.expect(heading("No segment yet")).toExist();
      })
    );

    it.effect("does not exist when the person goes back to its page", () =>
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

          yield* app.click(button("Add keys"));

          yield* app.type(label("Keys"), "ann");

          yield* app.submit(label("Keys"));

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

        yield* app
          .expect(role("alert").pipe(Locator.inside(role("alertdialog"))))
          .toHaveText("");
      })
    );
  }
);

const newUses = [{ environmentId: staging.id, flagId: flagOf(1).id }];

layer(browserAt(page, { ...withNewCheckout, newUses }))(
  "a segment that a flag started to use a moment ago",
  (it) => {
    it.effect("stays, and the dialog leads to the flag", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* app.click(button("Delete segment"));

        yield* app.expect(heading("Beta testers is still in use")).toExist();

        yield* app
          .expect(
            role("link", { name: "New checkout" }).pipe(
              Locator.inside(role("alertdialog"))
            )
          )
          .toHaveAttribute("href", "/projects/kiosk/flags/flag-1?env=staging");

        yield* app.expect(button("Delete segment")).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/projects/kiosk/segments", { isSignedIn: true }))(
  "the form for a new segment",
  (it) => {
    it.effect("is free again after a person left the page during a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const open = role("button", { name: "New segment" });

        yield* app.click(open);

        yield* app.type(label("Name"), "Night owls");

        yield* leaveWhileSaving(app, ["Create segment", "Cancel"]);

        yield* app.click(open);

        yield* app
          .expect(role("button", { name: "Create segment" }))
          .toHaveAttribute("aria-disabled", false);
      })
    );
  }
);
