import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const attribute = HtmlLocator.label("Attribute");
const complete = button(/^Complete rule/u);
const mistake = Locator.text("Enter an attribute, such as country.");

describe.each([
  { address: flagPage, page: "a flag" },
  { address: "/projects/kiosk/segments/beta", page: "a segment" },
])("the parts of $page", ({ address }) => {
  layer(browserAt(address, withNewCheckout))("with a new rule", (it) => {
    it.effect("ask a person only once to complete it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const goToHistory = leaveFor(`${address}?view=history`);

        yield* app.click(button("Add rule"));

        yield* goToHistory;

        yield* app.click(complete);

        yield* app.expect(attribute).toExist();

        yield* app.expect(mistake).toExist();

        yield* goToHistory;

        yield* leaveFor(address);

        yield* app.expect(attribute).toExist();

        yield* app.expect(mistake).toBeAbsent();

        yield* app.click(complete);

        yield* app.expect(attribute).toBeFocused();

        yield* app.expect(mistake).toExist();
      })
    );
  });
});
