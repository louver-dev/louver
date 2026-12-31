import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "#test/setup/browser.ts";

const { role } = HtmlLocator;

const names = ["Apple Pay", "New checkout", "Old checkout"];

/** A browser at the audit log of a project with the flags "Apple Pay", "New checkout" and "Old checkout". The search is beside the page. */
export const besideAuditLog = browserAt("/projects/kiosk/audit-log", {
  flags: Arr.map(names, (name, index) =>
    flagOf(index + 1, { name: NameSchema.make(name) })
  ),
  isSignedIn: true,
});

/** The field that finds a flag from any page. */
export const search = role("combobox", { name: "Go to a flag" });

/** A flag that the search found. */
export const option = (name: string) =>
  role("option", { name: new RegExp(name, "u") });

/** Opens the dashboard and the search, and waits for the first flags. */
export const openSearch = Effect.tap(openApp, (app) =>
  app
    .click(search)
    .pipe(Effect.andThen(app.expect(option("Apple Pay")).toExist()))
);
