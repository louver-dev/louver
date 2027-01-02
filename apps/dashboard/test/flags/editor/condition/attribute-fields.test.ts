import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { attributesOf } from "#test/setup/louver/rules/attributes.ts";
import {
  createCanary,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

const plan = {
  attribute: "plan",
  kind: "user",
  types: [],
  values: ["free", "pro"],
};

const seats = {
  attribute: "seats",
  kind: "team",
  types: ["number"],
  values: [],
} as const;

const attribute = label("Attribute");
const values = label("Values", { exact: false });
const option = (name: string) => role("option", { name });
const dialog = role("dialog");

const addRule = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(button("Add rule"));

  return app;
});

const level = { ...plan, attribute: "level", values: ["1", "2"] };
const planOfTeam = { ...plan, kind: "team" };

layer(
  browserAt(flagPage, {
    ...withNewCheckout,
    attributes: attributesOf([level, plan, planOfTeam, seats]),
  }),
  { buildPerTest: true }
)("the fields of a condition", (it) => {
  it.effect("a person makes the rule “plan is pro” without typing", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.click(attribute);

      yield* app.click(option("plan"));

      yield* app.expect(attribute).toHaveValue("plan");

      yield* app.expect(option("seats team")).toBeAbsent();

      yield* app.click(label("pro"));

      yield* app.expect(values).toHaveValue("pro");

      yield* app.click(button("Review change"));

      yield* app
        .expect(
          Locator.text("When plan is pro: On").pipe(Locator.inside(dialog))
        )
        .toExist();
    })
  );

  it.effect("picks an attribute of another kind with its kind", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.click(attribute);

      yield* app.click(option("seats team"));

      yield* app.expect(attribute).toHaveValue("seats");

      yield* app.expect(label("Kind")).toHaveValue("team");
    })
  );

  it.effect("picks a suggestion that the person typed in full", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(attribute, "team.seats");

      yield* app.click(option("seats team"));

      yield* app.expect(attribute).toHaveValue("seats");

      yield* app.expect(label("Kind")).toHaveValue("team");

      yield* app.expect(option("seats")).toBeAbsent();
    })
  );

  it.effect("picks the right one of two attributes with the same name", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(label("Kind"), "team");

      yield* app.type(attribute, "plan");

      yield* app.expect(option("plan")).toExist();

      yield* app.click(option("plan user"));

      yield* app.expect(label("Kind")).toHaveValue("user");
    })
  );

  it.effect("marks an unfinished text as soon as the person leaves it", () =>
    Effect.gen(function* () {
      const app = yield* addRule;
      const mark = Locator.text(/^No app describes “pla”/u);

      yield* app.type(attribute, "pla");

      yield* app.expect(mark).toBeAbsent();

      yield* app.focus(attribute);

      yield* app.focus(values);

      yield* app.expect(mark).toExist();
    })
  );

  it.effect("asks for quotes around numbers that apps send as texts", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(attribute, "level");

      yield* app.type(values, "1, 2");

      yield* app
        .expect(
          Locator.text(
            '“level” is known as text. Write "1" and "2", with quotes.'
          )
        )
        .toExist();
    })
  );

  it.effect("says that a comparison with a number never fits a text", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(attribute, "seats");

      yield* app.type(label("Kind"), "te");

      yield* app.expect(Locator.text(/^No app describes/u)).toBeAbsent();

      yield* app.type(label("Kind"), "team");

      yield* app.change(label("Comparison"), "greaterThanOrEqual.is");

      yield* app.type(attribute, "plan");

      yield* app
        .expect(
          Locator.text(
            /^This comparison never fits what is known about “team.plan”/u
          )
        )
        .toExist();
    })
  );

  it.effect("takes back a pressed value without the typed ones", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(attribute, "plan");

      yield* app.type(values, "max");

      yield* app.click(label("pro"));

      yield* app.click(button("Undo"));

      yield* app.expect(values).toHaveValue("max");
    })
  );

  it.effect("marks an unknown attribute, and still saves the rule", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      const mark = Locator.text("No app describes “plna”. Check the spelling.");

      yield* app.type(attribute, "pl");

      yield* app.expect(Locator.text(/^No app describes/u)).toBeAbsent();

      yield* app.type(attribute, "plna");

      yield* app.type(values, "pro");

      yield* app.expect(mark).toExist();

      yield* app.click(button(/^plna is pro/u));

      yield* app.expect(attribute).toBeAbsent();

      yield* app.expect(mark).toExist();

      yield* app.click(button("Review change"));

      yield* app.click(button("Save in Production"));

      yield* app.expect(Locator.text("Saved in Production")).toExist();
    })
  );

  it.effect("marks an unknown value until the person repairs it", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      const mark = Locator.text("No app describes the value pr0 for “plan”.");

      yield* app.type(attribute, "plan");

      yield* app.type(values, "pr");

      yield* app.expect(Locator.text(/^No app describes/u)).toBeAbsent();

      yield* app.type(values, "pr0");

      yield* app.expect(mark).toExist();

      yield* app.type(values, "pro");

      yield* app.expect(mark).toBeAbsent();
    })
  );
});

const described = attributesOf([plan]);

layer(browserAt(flagPage, { ...withNewCheckout, attributes: described }))(
  "the fields of a condition while an app starts",
  (it) => {
    it.effect("know a new attribute without a reload", () =>
      Effect.gen(function* () {
        const app = yield* addRule;
        const mark = Locator.text(/^No app describes “country”/u);

        yield* app.type(attribute, "country");

        yield* app.expect(mark).toExist();

        yield* Ref.set(described, [
          { ...plan, attribute: "country", values: ["DE"] },
          plan,
        ]);

        yield* createCanary;

        yield* app.expect(mark).toBeAbsent();

        yield* app.click(label("DE"));

        yield* app.expect(values).toHaveValue("DE");
      })
    );
  }
);

layer(
  browserAt("/projects/kiosk/segments/beta", {
    ...withNewCheckout,
    attributes: attributesOf([seats]),
  })
)("the fields of a condition of a segment", (it) => {
  it.effect("mark the kind that no app describes", () =>
    Effect.gen(function* () {
      const app = yield* addRule;

      yield* app.type(attribute, "city");

      yield* app.type(label("Kind"), "shop");

      yield* app
        .expect(
          Locator.text("No app describes “shop.city”. Check the spelling.")
        )
        .toExist();
    })
  );
});
