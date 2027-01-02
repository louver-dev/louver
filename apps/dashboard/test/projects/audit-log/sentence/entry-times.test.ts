import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openAppIn } from "#test/setup/browser.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";

const { role } = HtmlLocator;

const log = logOf([
  entryOf(
    1,
    AuditEventSchema.cases["auditLog.timesSet"].make({
      others: "forever",
      signIns: "365 days",
    })
  ),
]);

layer(
  browserAt("/audit-log?about=auditLog", {
    log,
    isSignedIn: true,
  })
)("a sentence about how long entries stay", (it) => {
  it.effect("says both times in the language of the person", () =>
    Effect.gen(function* () {
      const app = yield* openAppIn("de");

      yield* app
        .expect(
          Locator.text(
            "Lena Hofmann hat geändert, wie lange Einträge bleiben. Anmeldungen: 1 Jahr, alle anderen: für immer."
          )
        )
        .toExist();

      yield* app.expect(role("button", { name: "Thema, Protokoll" })).toExist();
    })
  );
});
