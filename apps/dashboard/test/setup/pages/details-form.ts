import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { alert, openApp } from "#test/setup/browser.ts";

const { label, role } = HtmlLocator;

const dialog = role("dialog", { name: "Edit details" });

/** The form for the name and the description of a flag or a segment. `news` says what somebody else changed meanwhile. */
export const detailsForm = {
  dialog,
  description: label("Description", { exact: false }),
  error: alert.pipe(Locator.inside(dialog)),
  name: label("Name"),
  news: role("status").pipe(
    Locator.inside(dialog),
    Locator.and(Locator.not(Locator.className("sr-only")))
  ),
  open: role("button", { name: "Edit details" }),
  save: role("button", { name: "Save details" }),
};

/** Opens the dashboard at a flag or a segment, and the form for its details. */
export const openDetails = Effect.tap(openApp, (app) =>
  app.click(detailsForm.open)
);
