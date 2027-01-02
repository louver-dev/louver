import { layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas } from "#test/setup/kiosk.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, link } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

const dock = role("region", { name: "Your draft" });
const inDock = (name: string) => button(name).pipe(Locator.inside(dock));
const onShare = label("Share of On in percent");
const offShare = label("Share of Off in percent");

const emailNote = Locator.text(/^This looks like an email\./u).pipe(
  Locator.inside(role("status"))
);

const suggested = (list: string, value: string) =>
  Locator.attr("value", value).pipe(Locator.inside(Locator.attr("id", list)));

const openWithSeats = Effect.fnUntraced(function* (values: string) {
  const app = yield* openApp;

  yield* app.click(button("Add rule"));

  yield* app.type(label("Attribute"), "seats");

  yield* app.type(label("Values", { exact: false }), values);

  return app;
});

const signedIn = browserAt(flagPage, withNewCheckout);

layer(signedIn, { buildPerTest: true })("the editor of a flag", (it) => {
  it.effect("says what a new rule needs before anybody can save it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add rule"));

      yield* app.click(inDock("Complete rule 2"));

      yield* app
        .expect(Locator.text("Enter an attribute, such as country."))
        .toExist();

      yield* app.type(label("Attribute"), "country");

      yield* app.click(inDock("Complete rule 2"));

      yield* app.expect(Locator.text("Enter a value.")).toExist();

      yield* app.type(label("Values", { exact: false }), "DE, AT");

      yield* app.click(inDock("Review change"));

      yield* app
        .expect(
          Locator.text("When country is DE or AT: On").pipe(
            Locator.inside(role("dialog"))
          )
        )
        .toExist();
    })
  );

  it.effect("suggests the kinds and attributes that its segments use", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(suggested("known-kinds", "organization")).toExist();

      yield* app.click(button("Add rule"));

      yield* app.click(label("Attribute"));

      yield* app
        .expect(role("option", { name: "plan organization" }))
        .toExist();
    })
  );

  it.effect("keeps the shares at 100 percent together", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(onShare, "30,5");

      yield* app.expect(offShare).toHaveValue("69.5");

      yield* app.type(onShare, "300");

      yield* app.focus(onShare);

      yield* app.focus(offShare);

      yield* app.expect(Locator.text("Enter 100 at most.")).toExist();

      yield* app.expect(inDock("Complete rule 1")).toExist();

      yield* app.expect(inDock("Review change")).toBeAbsent();

      yield* app.click(inDock("Undo"));

      yield* app.expect(onShare).toHaveValue("12.5");

      yield* app.expect(Locator.text("Enter 100 at most.")).toBeAbsent();
    })
  );

  it.effect("does not save a distribution without a kind that divides it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Everyone else"));

      yield* app.click(button("Distribution"));

      yield* app.type(label("Divide by"), "two words");

      yield* app.click(inDock("Complete “Everyone else”"));

      yield* app
        .expect(Locator.text("Enter a kind without spaces, such as user."))
        .toExist();

      yield* app.type(label("Divide by"), "device");

      yield* app
        .expect(
          Locator.text(
            "Set the shares in the row above. The same key for device always gets the same variant."
          )
        )
        .toExist();

      yield* app.click(inDock("Discard"));

      yield* app.expect(label("Divide by")).toBeAbsent();
    })
  );

  it.effect("prefers an ID to an email, and still takes the email", () =>
    Effect.gen(function* () {
      const app = yield* openWithSeats("ann@example.com");

      yield* app.expect(emailNote).toHaveCount(1);

      yield* app
        .expect(link("Delete an email everywhere"))
        .toHaveAttribute("href", "/delete-key");

      yield* app.type(label("Values", { exact: false }), "@example.com");

      yield* app.expect(emailNote).toBeAbsent();

      yield* app.click(button("Add exception"));

      yield* app.type(label("Keys"), "4711, bob@example.com, cem@example.com");

      yield* app.expect(emailNote).toHaveCount(1);

      yield* app.submit(label("Keys"));

      yield* app
        .expect(
          button("Person is ann, 4711, bob@example.com, or cem@example.com")
        )
        .toExist();
    })
  );

  it.effect("takes back one field with each undo", () =>
    Effect.gen(function* () {
      const app = yield* openWithSeats("5");

      yield* app.click(inDock("Undo"));

      yield* app.expect(label("Attribute")).toHaveValue("seats");

      yield* app.expect(label("Values", { exact: false })).toHaveValue("");
    })
  );

  it.effect("shows values from several lines in one for a single number", () =>
    Effect.gen(function* () {
      const app = yield* openWithSeats("10\n\n20\n");

      yield* app.change(label("Comparison"), "greaterThanOrEqual.is");

      yield* app.expect(label("Value")).toHaveValue("10, 20");
    })
  );

  it.effect("adds and removes exceptions", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add exception"));

      yield* app.click(button("Add exception"));

      yield* app.expect(Locator.text("Enter at least one key.")).toExist();

      yield* app.type(label("Keys"), "bob\ncem");

      yield* app.submit(label("Keys"));

      yield* app.click(button("Person is ann, bob, or cem"));

      yield* app.click(button("Remove ann"));

      yield* app.expect(button("Person is bob or cem")).toExist();
    })
  );

  it.effect(
    "says what a new exception needs until it has it or is cancelled",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const missing = Locator.text("Enter at least one key.");

        const wrongKind = Locator.text(
          "Enter a kind without spaces, such as user."
        );

        yield* app.click(button("Add exception"));

        yield* app.type(label("Kind"), "two words");

        yield* app.submit(label("Keys"));

        yield* app.focus(label("Keys"));

        yield* app.focus(label("Kind"));

        yield* app.focus(label("Keys"));

        yield* app.expect(missing).toExist();

        yield* app.expect(wrongKind).toExist();

        yield* app.type(label("Keys"), "bob");

        yield* app.expect(missing).toBeAbsent();

        yield* app.expect(wrongKind).toExist();

        yield* app.click(button("Cancel"));

        yield* app.click(button("Add exception"));

        yield* app.expect(label("Keys")).toExist();

        yield* app.expect(wrongKind).toBeAbsent();
      })
  );

  it.effect("changes the order with a button too", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add rule for a segment"));

      yield* app.click(button("Move up"));

      yield* app
        .expect(role("group", { name: "Rule 1 serves" }))
        .toHaveText("On");

      yield* app.click(inDock("Undo"));

      yield* app
        .expect(role("group", { name: "Rule 2 serves" }))
        .toHaveText("On");
    })
  );
});

const oneVariant = { ...untouched, on: true };

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    flags: [
      flagOf(1, {
        defaultVariants: { off: "off", on: "off" },
        variants: [{ id: "off", value: "white" }],
      }),
    ],
    revisions: savedByJonas([oneVariant]),
  }),
  { buildPerTest: true }
)("the editor of a flag with one variant", (it) => {
  it.effect("does not offer a distribution", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Everyone"));

      yield* app.expect(Locator.text("They get")).toExist();

      yield* app.expect(button("Distribution")).toBeAbsent();
    })
  );
});

layer(browserAt(flagPage, { ...withNewCheckout, user: jonas }))(
  "the editor of somebody who is no owner",
  (it) => {
    it.effect("does not link to a page that only owners see", () =>
      Effect.gen(function* () {
        const app = yield* openWithSeats("ann@example.com");

        yield* app.expect(emailNote).toExist();

        yield* app.expect(link("Delete an email everywhere")).toBeAbsent();
      })
    );
  }
);
