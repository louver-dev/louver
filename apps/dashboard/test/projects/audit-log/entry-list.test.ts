import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit-event";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { entryOf, logOf } from "../../setup/louver/audit-log.ts";
import type { Entry } from "../../setup/louver/audit-log.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagOf } from "../../setup/overview.ts";

const { role } = HtmlLocator;

const flags = Arr.makeBy(70, (index) => flagOf(index + 1));

const changes = Arr.map(flags, ({ id, key, projectId }, index) =>
  entryOf(
    index + 1,
    AuditEventSchema.cases["flag.updated"].make({ flagId: id, key, projectId })
  )
);

const pageWith = (entries: readonly Entry[]) => {
  const log = logOf(entries);

  return {
    log,
    page: browserAt("/projects/kiosk/audit-log", {
      flags,
      log,
      isSignedIn: true,
    }),
  };
};

const showOlder = role("button", { name: "Show older" });

const status = (text: string) =>
  Locator.and(role("status"), Locator.text(text));

const end = Locator.text("These are all changes.");

const changeOf = (flag: string) =>
  Locator.make(`the change of ${flag}`, (root) =>
    Arr.filter(Locator.all(root, role("listitem")), (entry) =>
      Str.endsWith(` ${flag}.`)(Locator.textOf(entry))
    )
  );

const long = pageWith(changes);

layer(long.page, { buildPerTest: true })("a long log", (it) => {
  it.effect("leads on to the older entries, and says where it ends", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(status("50 changes shown")).toExist();

      yield* app.expect(end).toBeAbsent();

      yield* app.click(showOlder);

      yield* eventually(app.expect(status("70 changes shown")).toExist());

      yield* app.expect(changeOf("Flag 20")).toBeFocused();

      yield* app.expect(end).toExist();

      yield* app.expect(showOlder).toBeAbsent();
    })
  );

  it.effect("keeps its entries when the older ones do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const tryAgain = role("button", { name: "Try again" });

      yield* Ref.set(mood, "gone");

      yield* app.click(showOlder);

      yield* eventually(
        app.expect(role("alert")).toHaveText("The older changes did not load.")
      );

      yield* app.expect(status("50 changes shown")).toExist();

      yield* app.expect(tryAgain).toBeFocused();

      yield* Ref.set(mood, "well");

      yield* app.click(tryAgain);

      yield* eventually(app.expect(changeOf("Flag 20")).toBeFocused());
    })
  );
});

const live = pageWith(Arr.take(changes, 2));

layer(live.page)("an open log", (it) => {
  it.effect("shows a new entry only when the person asks for it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const showNew = role("button", { name: "Show 1 new change" });

      yield* app.expect(status("2 changes shown")).toExist();

      yield* Ref.update(live.log, () => Arr.take(changes, 3));

      yield* TestHost.setVisible(false);

      yield* TestClock.adjust("6 seconds");

      yield* TestHost.setVisible(true);

      yield* eventually(app.expect(showNew).toExist());

      yield* app.expect(changeOf("Flag 3")).toBeAbsent();

      yield* app.click(showNew);

      yield* app.expect(changeOf("Flag 3")).toBeFocused();

      yield* app.expect(showNew).toBeAbsent();
    })
  );
});
