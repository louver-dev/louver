import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as DateTime from "effect/DateTime";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt } from "#test/setup/browser.ts";
import { kiosk, lena, production } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;
const { cases } = AuditEventSchema;

const limited = cases["environment.adminsOnlySet"].make({
  adminsOnly: true,
  environmentId: production.id,
  key: production.key,
  projectId: kiosk.id,
});

const signedIn = cases["user.signedIn"].make({
  method: "password",
  userId: lena.id,
});

const daysAgo = (days: number) => ({
  createdAt: DateTime.makeUnsafe(0).pipe(
    DateTime.subtract({ days }),
    DateTime.toDateUtc
  ),
});

/** A log with two old changes and one old sign-in. */
export const startLog = () =>
  logOf([
    entryOf(1, limited, daysAgo(400)),
    entryOf(2, limited, daysAgo(400)),
    entryOf(3, signedIn, daysAgo(40)),
  ]);

/** The dashboard at this `address`. Lena, an owner, has signed in. */
export const pageAt = (address: string, log = startLog()) =>
  browserAt(address, { log, isSignedIn: true });

const dialog = role("dialog");

/** What a person sees of the dialog. `opener` is the button on the page that opens it, and `loss` says how many entries the picked times delete. */
export const timesDialog = {
  dialog,
  loss: (start: string) =>
    Locator.text(new RegExp(`^Right now, ${start} older\\.`, "u")),
  noLoss: Locator.text("Right now, no entry is older."),
  opener: button("How long entries stay"),
  others: label("All other entries").pipe(Locator.inside(dialog)),
  problem: role("alert").pipe(Locator.inside(dialog)),
  save: button("Save"),
  signIns: label("Sign-ins").pipe(Locator.inside(dialog)),
};
