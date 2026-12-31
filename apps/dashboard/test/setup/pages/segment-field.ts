import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { openApp } from "#test/setup/browser.ts";
import { segmentOf } from "#test/setup/louver/segments/known.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";

import { button } from "./by-name.ts";

const { role } = HtmlLocator;

export const addRule = button("Add rule for a segment");

export const field = role("combobox", { name: "Segment" });

export const search = role("combobox", { name: "Search segments" });

export const option = role("option").pipe(
  Locator.inside(role("listbox", { name: "Segment" }))
);

/** Adds a rule for a segment to "New checkout", which has none yet. */
export const openRule = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(addRule);

  return app;
});

/** Opens the list of segments in a new rule. */
export const openList = Effect.gen(function* () {
  const app = yield* openRule;

  yield* app.keydown(field, "ArrowDown");

  return app;
});

/** "New checkout" in a project with 120 segments. */
export const many = {
  ...withNewCheckout,
  moreSegments: Arr.makeBy(119, (index) => segmentOf(index + 2)),
};
