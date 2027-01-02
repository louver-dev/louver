import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { button } from "#test/setup/pages/by-name.ts";

const attribute = HtmlLocator.label("Attribute");
const complete = button(/^Complete rule/u);
const mistake = Locator.text("Enter an attribute, such as country.");

describe.each([
  {
    address: flagPage,
    noVersion: /Nobody has configured the flag in Staging yet\./u,
    page: "a flag",
  },
  {
    address: "/projects/kiosk/segments/beta",
    noVersion: /Nobody has added anyone in Staging yet\./u,
    page: "a segment",
  },
])("the parts of $page", ({ address, noVersion }) => {
  layer(browserAt(`${address}?env=staging`, withNewCheckout))(
    "with a new rule",
    (it) => {
      it.effect("ask a person only once to complete it", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const goToHistory = leaveFor(`${address}?env=staging&view=history`);

          yield* app.click(button("Add rule"));

          yield* goToHistory;

          yield* app.click(complete);

          yield* app.expect(attribute).toExist();

          yield* app.expect(mistake).toExist();

          yield* goToHistory;

          yield* leaveFor(`${address}?env=staging`);

          yield* app.expect(attribute).toExist();

          yield* app.expect(mistake).toBeAbsent();

          yield* app.click(complete);

          yield* app.expect(attribute).toBeFocused();

          yield* app.expect(mistake).toExist();
        })
      );
    }
  );

  layer(browserAt(`${address}?env=staging&view=history`, withNewCheckout))(
    "without a version",
    (it) => {
      it.effect("say so in the history", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.expect(HtmlLocator.role("main")).toHaveText(noVersion);
        })
      );
    }
  );
});
