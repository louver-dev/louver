import { layer } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { savedByJonas, untouched } from "../../setup/flag-configs.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const check = role("region", { name: "Why does somebody see this?" });
const answer = role("status").pipe(Locator.inside(check));
const submit = role("button", { name: "Check" });
const person = label("Person");
const decides = Locator.text("Decides");

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the check for one person",
  (it) => {
    it.effect("says what somebody gets and lights up why", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(person, "ann");

        yield* app.submit(person);

        yield* app
          .expect(answer)
          .toHaveText("What ann gets:OnThere is an exception for ann.");

        yield* app.expect(decides).toExist();

        yield* app.type(person, "anna");

        yield* app.expect(answer).toHaveText("");

        yield* app.expect(decides).toBeAbsent();

        yield* app.submit(person);

        yield* app.expect(answer).toHaveText("What anna gets:OffNo rule fits.");
      })
    );

    it.effect(
      "offers what the segments ask for, and says what is missing",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(submit);

          yield* app
            .expect(Locator.text("Enter a key, such as the ID of a person."))
            .toExist();

          yield* app.type(person, "dora");

          yield* app.type(label("organization.plan"), "beta");

          yield* app.click(submit);

          yield* app
            .expect(Locator.text("Enter the key for organization."))
            .toExist();

          yield* app.type(label("organization"), "acme");

          yield* app.click(submit);

          yield* app
            .expect(
              Locator.text("Segment is Beta testers").pipe(
                Locator.inside(answer)
              )
            )
            .toExist();
        })
    );

    it.effect("answers for the saved version while there is a draft", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(role("switch"));

        yield* app.type(person, "ann");

        yield* app.click(submit);

        yield* app
          .expect(
            Locator.text(
              "This is the saved version. Your draft does not count yet."
            )
          )
          .toExist();
      })
    );
  }
);

const withConfig = (change: Partial<FlagConfig>) =>
  browserAt(flagPage, {
    ...withNewCheckout,
    revisions: savedByJonas([{ ...untouched, on: true, ...change }]),
  });

layer(
  withConfig({
    targets: [
      { keys: ["ann"], kind: "user", variant: "on" },
      { keys: ["bob"], kind: "user", variant: "on" },
    ],
  }),
  { buildPerTest: true }
)("the check of two lists with the same variant", (it) => {
  it.effect("lights up only the list with the person", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Person is ann" }));

      yield* app.expect(role("button", { name: "Remove bob" })).toBeAbsent();

      yield* app.type(person, "bob");

      yield* app.submit(person);

      yield* app.expect(decides).toHaveCount(1);
    })
  );
});
