import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving } from "#test/setup/away.ts";
import {
  addKeys,
  browserAt,
  comeBack,
  openApp,
  saveDraft,
} from "#test/setup/browser.ts";
import { jonas, production } from "#test/setup/kiosk.ts";
import {
  describeNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import {
  deleteBeta,
  goToBeta,
  goToSegments,
  renameBeta,
  replaceBeta,
  saveBeta,
  withPlans,
} from "#test/setup/segment-config.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const ruleButton = role("button", { name: /plan is beta/u });
const draft = role("region", { name: "Your draft" });
const heading = (name: string) => role("heading", { name });
const review = role("dialog", { name: "Save in Production?" });
const page = "/projects/kiosk/segments/beta";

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

        yield* saveDraft(app);

        yield* goToBeta("history");

        yield* app.click(button("Put version 1 into the draft"));

        yield* goToBeta();

        yield* app.expect(button("Person is ben")).toExist();

        yield* app.expect(button("Review change")).toExist();
      })
    );

    it.effect("go back without what is the same in the version in use", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveBeta(withPlans("free"));

        yield* saveBeta(withPlans("pro"), 2);

        yield* saveBeta(withPlans("free", "team"), 3);

        yield* goToBeta("history");

        yield* app.click(button("Put version 2 into the draft"));

        yield* app
          .expect(draft)
          .toHaveText(/Rule 2 removed: .*plan is team.*: In it(?! and)/u);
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

layer(browserAt(page, inUse), { buildPerTest: true })(
  "a segment that changes elsewhere",
  (it) => {
    it.effect("shows its new name and its new members by itself", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* saveBeta(theirs);

        yield* renameBeta("Night owls");

        yield* app.expect(button("Person is ben or cem")).toExist();

        yield* app.expect(heading("Night owls")).toExist();
      })
    );

    it.effect("keeps the draft, and offers to put it on top", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* addKeys(app, "ann");

        yield* saveBeta(theirs);

        yield* app.expect(button("Put mine on top")).toExist();

        yield* app.expect(button("Person is ben or ann")).toExist();
      })
    );
  }
);

layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
  "a segment with an open dialog",
  (it) => {
    it.effect("has no flags that fail to load after somebody deletes it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete"));

        yield* deleteBeta;

        yield* describeNewCheckout("Changed after that.");

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(button("Try again")).toBeAbsent();

        yield* app.expect(Locator.text(/No flag uses it/u)).toExist();
      })
    );

    it.effect("has a free form after a person left it during a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Edit details"));

        yield* app.type(label("Name"), "Night owls");

        yield* leaveWhileSaving(app, ["Save details", "Cancel"]);

        yield* app.click(button("Edit details"));

        yield* app
          .expect(button("Save details"))
          .toHaveAttribute("aria-disabled", false);
      })
    );

    it.effect("does not give its name to one that replaces it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Edit details"));

        yield* app.type(label("Name"), "Old testers");

        yield* replaceBeta;

        yield* comeBack;

        yield* app.expect(heading("Night owls")).toExist();

        yield* app.expect(role("dialog")).toBeAbsent();
      })
    );
  }
);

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

      yield* saveDraft(app);

      yield* app
        .expect(
          role("heading", {
            name: "In the meantime, Jonas Öztürk saved a change",
          })
        )
        .toExist();

      yield* app.click(button("Put mine on top"));

      yield* app.expect(button("Person is ben, ann, or cem")).toExist();

      yield* saveDraft(app);

      yield* app.expect(Locator.text("Saved in Production")).toExist();
    })
  );
});

const readOnly = { ...withNewCheckout, isForAdmins: true, user: jonas };

layer(browserAt(page, readOnly))("a segment that only admins change", (it) => {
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
});

const segmentKeys = Arr.makeBy(6000, (index) => `person-${index}`);
const longToRead = { ...readOnly, segmentKeys };

layer(browserAt(page, longToRead))("a long list of keys", (it) => {
  it.effect("is there as a whole for somebody who only reads it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(
          Locator.text(/^person-0, person-1, .*, and person-5999$/u).pipe(
            Locator.inside(role("group", { name: "All 6,000 keys" }))
          )
        )
        .toExist();
    })
  );
});

layer(browserAt(`${page}?env=production&view=history&revision=1`, inUse), {
  buildPerTest: true,
})("a link to one version of a segment", (it) => {
  it.effect("stays there when somebody saves another version", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(heading("Version 1")).toExist();

      yield* saveBeta({ excluded: [], included: [], rules: [] });

      yield* app
        .expect(role("link", { name: "History 2" }))
        .toHaveAttribute("href", `${page}?env=production&view=history`);

      yield* app.expect(heading("Version 1")).toExist();

      yield* app.expect(heading("Version 2")).toBeAbsent();
    })
  );
});
