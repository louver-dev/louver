import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";

const { role } = HtmlLocator;
const { cases } = AuditEventSchema;

const projectId = kiosk.id;
const plan = { attribute: "plan", kind: "user", projectId };
const seats = { attribute: "seats", kind: "team", projectId };

const log = logOf([
  entryOf(1, cases["attribute.entered"].make(plan)),
  entryOf(2, cases["attribute.deleted"].make(seats)),
]);

layer(browserAt("/projects/kiosk/audit-log", { isSignedIn: true, log }))(
  "a sentence about an attribute",
  (it) => {
    it.effect("leads to the attribute, if it is still there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Effect.forEach(
          [
            "Lena Hofmann entered the attribute plan of user.",
            "Lena Hofmann deleted the attribute seats of team.",
          ],
          (sentence) => app.expect(Locator.text(sentence)).toExist(),
          { concurrency: 1, discard: true }
        );

        yield* app
          .expect(role("link", { name: "plan" }))
          .toHaveAttribute(
            "href",
            "/projects/kiosk/settings?query=plan&view=attributes"
          );

        yield* app.expect(role("link", { name: "seats" })).toBeAbsent();
      })
    );
  }
);
