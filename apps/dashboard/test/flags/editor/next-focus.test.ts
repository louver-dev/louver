import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { savedByJonas, untouched } from "#test/setup/louver/flag-configs.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });

const ruleFor = (segment: string) => ({
  conditions: [{ segment, negate: false, type: "segment" as const }],
  id: segment,
  serve: { type: "variant" as const, variant: "on" },
});

const config = {
  ...untouched,
  on: true,
  rules: [ruleFor("beta"), ruleFor("staff"), ruleFor("press")],
  targets: [
    { keys: ["ann", "bob"], kind: "user", variant: "on" },
    { keys: ["acme"], kind: "organization", variant: "on" },
  ],
};

const ruleButton = (segment: string) => button(`Segment is ${segment}`);

const signedIn = browserAt(flagPage, {
  ...withNewCheckout,
  revisions: savedByJonas([config]),
});

layer(signedIn, { buildPerTest: true })(
  "the focus, when the pressed button goes away,",
  (it) => {
    it.effect("goes back to the button that opened the form", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Add exception"));

        yield* app.click(button("Cancel"));

        yield* app.expect(button("Add exception")).toBeFocused();
      })
    );

    it.effect("goes to the next exception, and then to the next row", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Person is ann or bob"));

        yield* app.click(button("Remove ann"));

        yield* app.expect(button("Remove bob")).toBeFocused();

        yield* app.click(button("Remove bob"));

        yield* app.expect(button("organization is acme")).toBeFocused();
      })
    );

    it.effect("stays in an open row when somebody joins it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("organization is acme"));

        yield* app.click(button("Add exception"));

        yield* app.type(label("Kind"), "organization");

        yield* app.type(label("Keys"), "umbrella");

        yield* app.submit(label("Keys"));

        yield* app.click(button("Remove acme"));

        yield* app.expect(button("Remove umbrella")).toBeFocused();
      })
    );

    it.effect("stays on a button that moves the rule", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(ruleButton("press"));

        yield* app.click(button("Move up"));

        yield* app.expect(button("Move up")).toBeFocused();

        yield* app.click(button("Move up"));

        yield* app.expect(button("Move down")).toBeFocused();
      })
    );

    it.effect("goes to the row after a deleted rule", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(ruleButton("press"));

        yield* app.click(button("Add exception"));

        yield* app.click(button("Delete rule"));

        yield* app.expect(button("Everyone else")).toBeFocused();
      })
    );
  }
);
