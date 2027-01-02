import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";

const deletion = AuditEventSchema.cases["contextKey.deleted"].make({
  flags: 2,
  olderVersions: 1200,
  projectId: kiosk.id,
  segments: 1,
});

layer(
  browserAt("/projects/kiosk/audit-log", {
    isSignedIn: true,
    log: logOf([entryOf(1, deletion)]),
  })
)("a sentence about a deleted key", (it) => {
  it.effect("says how much changed, but not which key it was", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(
          Locator.text(
            "Lena Hofmann deleted a key. Changed with it: flags: 2, segments: 1, older versions: 1,200."
          )
        )
        .toExist();
    })
  );
});
