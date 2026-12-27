import { layer } from "@effect/vitest";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { savedByJonas, untouched } from "../../setup/louver/flag-configs.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";
import { renameBeta, saveBeta } from "../../setup/segment-config.ts";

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

    it.effect("never shows the answer for another person", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.type(person, "ann");

        yield* app.submit(person);

        yield* app.expect(decides).toExist();

        yield* Ref.set(mood, "late");

        yield* app.type(person, "anna");

        yield* app.submit(person);

        yield* app.expect(answer).toHaveText("");

        yield* TestClock.adjust("11 seconds");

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

    it.effect("follows what somebody else changes in a segment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const nameInAnswer = Locator.text("Segment is Night owls").pipe(
          Locator.inside(answer)
        );

        yield* app.type(person, "cem");

        yield* app.submit(person);

        yield* app.expect(answer).toHaveText("What cem gets:OffNo rule fits.");

        yield* renameBeta("Night owls");

        yield* saveBeta({
          excluded: [],
          included: [{ keys: ["cem"], kind: "user" }],
          rules: [],
        });

        yield* app.expect(nameInAnswer).toExist();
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

const halfFor = (kind: string) => ({
  kind,
  split: [
    { variant: "on", weight: 50_000 },
    { variant: "off", weight: 50_000 },
  ],
  type: "rollout" as const,
});

const withConfig = (change: Partial<FlagConfig>) =>
  browserAt(flagPage, {
    ...withNewCheckout,
    revisions: savedByJonas([{ ...untouched, on: true, ...change }]),
  });

layer(withConfig({ fallthrough: halfFor("user") }), { buildPerTest: true })(
  "the check of a flag with a distribution and no rules",
  (it) => {
    it.effect("does not say that everyone gets the same", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(
            Locator.text(
              "There are no rules. Everyone gets a variant by these shares."
            )
          )
          .toExist();

        yield* app.type(person, "ann");

        yield* app.submit(person);

        yield* app
          .expect(
            Locator.text(
              "There are no rules, only the distribution for everyone."
            )
          )
          .toExist();
      })
    );
  }
);

layer(
  withConfig({
    fallthrough: halfFor("user"),
    targets: [
      { keys: [], kind: "user", variant: "on" },
      { keys: [], kind: "user", variant: "off" },
      { keys: [], kind: "device", variant: "on" },
    ],
  })
)("the check of a flag with exceptions for nobody", (it) => {
  it.effect("does not ask for their kind and does not count them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(label("device")).toBeAbsent();

      yield* app.type(person, "ann");

      yield* app.submit(person);

      yield* app
        .expect(
          Locator.text(
            "There are no rules, only the distribution for everyone."
          )
        )
        .toExist();
    })
  );
});

layer(withConfig({ fallthrough: halfFor("organization") }), {
  buildPerTest: true,
})("a flag that divides organizations", (it) => {
  it.effect("says what somebody without an organization gets", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(
          Locator.text(
            "There are no rules. These shares apply to everyone with a key for organization. Without one, people get Off."
          )
        )
        .toExist();
    })
  );
});

layer(
  withConfig({
    rules: [{ conditions: [], id: "r1", serve: halfFor("organization") }],
  }),
  { buildPerTest: true }
)("the check of a rule that divides by another kind", (it) => {
  it.effect("says which key the rule needs", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(person, "ann");

      yield* app.submit(person);

      yield* app
        .expect(answer)
        .toHaveText(
          "What ann gets:OnNo rule decides.Rule 1 does not count, because it needs a key for organization."
        );
    })
  );
});

layer(
  withConfig({
    rules: [
      {
        conditions: [
          {
            attribute: "country",
            kind: "user",
            negate: false,
            test: { operator: "in", values: ["DE"] },
            type: "attribute",
          },
        ],
        id: "r1",
        serve: halfFor("organization"),
      },
    ],
  }),
  { buildPerTest: true }
)("the check of a rule that does not fit", (it) => {
  it.effect("does not ask for a key that would change nothing", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(person, "ann");

      yield* app.type(label("country"), "FR");

      yield* app.submit(person);

      yield* app.expect(answer).toHaveText("What ann gets:OnNo rule fits.");
    })
  );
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

      yield* app.type(person, "bob");

      yield* app.submit(person);

      yield* app.expect(Locator.text("Person is bobDecides")).toExist();

      yield* app.expect(decides).toHaveCount(1);
    })
  );

  it.effect("lights up nobody else after the exception is removed", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Person is ann" }));

      yield* app.click(role("button", { name: "Remove ann" }));

      yield* app.expect(role("button", { name: "Remove bob" })).toBeAbsent();

      yield* app.type(person, "ann");

      yield* app.submit(person);

      yield* app
        .expect(Locator.text("There is an exception for ann."))
        .toExist();

      yield* app.expect(decides).toBeAbsent();
    })
  );
});
