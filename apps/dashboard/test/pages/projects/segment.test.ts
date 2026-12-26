import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import {
  browserAt,
  comeBack,
  eventually,
  openApp,
} from "../../setup/browser.ts";
import { jonas, production, staging } from "../../setup/kiosk.ts";
import { withNewCheckout } from "../../setup/new-checkout.ts";
import { flagOf } from "../../setup/overview.ts";
import {
  goToBeta,
  goToSegments,
  replaceBeta,
  saveBeta,
} from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const ruleButton = role("button", { name: /plan is beta/u });
const draft = role("region", { name: "Your draft" });
const heading = (name: string) => role("heading", { name });
const review = role("dialog", { name: "Save in Production?" });
const page = "/projects/kiosk/segments/beta";

const addKeys = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  keys: string
) {
  yield* app.click(button("Add keys"));

  yield* app.type(label("Keys"), keys);

  yield* app.submit(label("Keys"));
});

const save = Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
  yield* app.click(button("Review change"));

  yield* app.click(button("Save in Production"));
});

const inUse = {
  ...withNewCheckout,
  segmentUses: [{ environmentId: production.id, flagId: flagOf(1).id }],
};

layer(browserAt(page, inUse), { buildPerTest: true })(
  "the members of a segment",
  (it) => {
    it.effect("get several keys in one step", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "ann, bob");

        yield* app.expect(button("Person is ben, ann, or bob")).toExist();

        yield* app.click(button("Undo"));

        yield* app.expect(button("Person is ben")).toExist();
      })
    );

    it.effect("can be thousands", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const people = Arr.makeBy(6000, (index) => `person-${index}`);

        yield* addKeys(app, Arr.join(people, "\n"));

        yield* app
          .expect(role("button", { name: /person-5998, or person-5999$/u }))
          .toExist();

        yield* app.click(button("Review change"));

        yield* app.expect(review).toExist();
      })
    );

    it.effect("are named in the draft when they go away", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(ruleButton);

        yield* app.click(button("Delete rule"));

        yield* app
          .expect(draft)
          .toHaveText(/Rule 1 removed: .*plan is beta.*: In it/u);

        yield* app.click(button("Person is ben"));

        yield* app.click(button("Remove ben"));

        yield* app
          .expect(draft)
          .toHaveText(/Removed: ben: In it and 1 more change/u);
      })
    );

    it.effect("wait in a draft that the list marks", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "ann");

        yield* goToSegments;

        yield* app
          .expect(Locator.text("Draft").pipe(Locator.inside(role("rowheader"))))
          .toExist();
      })
    );

    it.effect("change after a review that names the active flags", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "ann");

        yield* app.click(button("Review change"));

        yield* app
          .expect(
            role("link", { name: "New checkout" }).pipe(Locator.inside(review))
          )
          .toExist();

        yield* app.click(button("Save in Production"));

        yield* app.expect(Locator.text("Saved in Production")).toExist();

        yield* app.expect(role("link", { name: "History 2" })).toExist();
      })
    );

    it.effect("go back to an older version through the draft", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "ann");

        yield* save(app);

        yield* goToBeta("history");

        yield* app.click(button("Put version 1 into the draft"));

        yield* goToBeta();

        yield* app.expect(button("Person is ben")).toExist();

        yield* app.expect(button("Review change")).toExist();
      })
    );
  }
);

layer(browserAt(page, inUse), { buildPerTest: true })(
  "the focus, when the last row of a segment goes away,",
  (it) => {
    it.effect("goes to the button that adds a rule", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(ruleButton);

        yield* app.click(button("Delete rule"));

        yield* app.expect(button("Add rule")).toBeFocused();

        yield* app.click(button("Person is ben"));

        yield* app.click(button("Remove ben"));

        yield* app.expect(button("Add rule")).toBeFocused();
      })
    );

    it.effect("goes to the button of the open form", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(ruleButton);

        yield* app.click(button("Add keys"));

        yield* app.click(button("Delete rule"));

        yield* app.expect(button("Add keys")).toBeFocused();
      })
    );
  }
);

const theirs = {
  excluded: [],
  included: [{ keys: ["ben", "cem"], kind: "user" }],
  rules: [],
};

layer(browserAt(page, inUse))("a segment that changes elsewhere", (it) => {
  it.effect("shows its new members with the next answer of the server", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* saveBeta(theirs);

      yield* app.click(button("Edit details"));

      yield* app.type(label("Description", { exact: false }), "They try it.");

      yield* app.click(button("Save details"));

      yield* app.expect(Locator.text("They try it.")).toExist();

      yield* app.expect(button("Person is ben or cem")).toExist();
    })
  );
});

const goBack = Effect.flatMap(Router.Router, ({ back }) => back);

layer(browserAt(page, inUse), { buildPerTest: true })(
  "a segment that changes while the person looks at the list",
  (it) => {
    it.effect.each([
      ["a link", goToBeta()],
      ["Back", goBack],
    ] as const)("shows its new members after %s", ([, open]) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(button("Person is ben")).toExist();

        yield* saveBeta(theirs);

        yield* goToSegments;

        yield* app.expect(role("link", { name: "Beta testers" })).toExist();

        yield* open;

        yield* app.expect(button("Person is ben or cem")).toExist();
      })
    );
  }
);

const rival = { ...inUse, segmentRival: theirs };

layer(browserAt(page, rival))("a segment that somebody else saves", (it) => {
  it.effect("keeps both changes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* addKeys(app, "ann");

      yield* save(app);

      yield* eventually(
        app
          .expect(
            role("heading", {
              name: "In the meantime, Jonas Öztürk saved a change",
            })
          )
          .toExist()
      );

      yield* app.click(button("Put mine on top"));

      yield* app.expect(button("Person is ben, ann, or cem")).toExist();

      yield* save(app);

      yield* app.expect(Locator.text("Saved in Production")).toExist();
    })
  );
});

const forAdmins = { ...withNewCheckout, isForAdmins: true };

layer(browserAt(page, { ...forAdmins, user: jonas }))(
  "a segment that only admins change",
  (it) => {
    it.effect("is there to read for an editor", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text("Only admins can change", { exact: false }))
          .toExist();

        yield* app.expect(Locator.text("ben")).toExist();

        yield* app.expect(button("Add keys")).toBeAbsent();

        yield* app.expect(button("Edit details")).toExist();

        yield* app.expect(button("Delete")).toBeAbsent();
      })
    );
  }
);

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

        yield* app.expect(role("link", { name: "Night owls" })).toExist();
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
