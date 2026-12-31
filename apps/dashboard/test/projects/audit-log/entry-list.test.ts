import { layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit-event";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import type { Entry } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { describeNewCheckout } from "#test/setup/new-checkout.ts";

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

      yield* app.expect(status("70 changes shown")).toExist();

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

      yield* app
        .expect(role("alert"))
        .toHaveText("The older changes did not load.");

      yield* app.expect(status("50 changes shown")).toExist();

      yield* app.expect(tryAgain).toBeFocused();

      yield* Ref.set(mood, "well");

      yield* app.click(tryAgain);

      yield* app.expect(changeOf("Flag 20")).toBeFocused();
    })
  );
});

const renamed = pageWith([
  ...changes,
  entryOf(
    71,
    AuditEventSchema.cases["flag.updated"].make({
      flagId: flagOf(1).id,
      key: flagOf(1).key,
      projectId: kiosk.id,
    })
  ),
]);

layer(renamed.page)(
  "a flag that somebody renames while a log is open",
  (it) => {
    it.effect("has its new name in all entries once older ones are there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(changeOf("Flag 1")).toExist();

        yield* describeNewCheckout("The new way to pay.");

        yield* app.click(showOlder);

        yield* app.expect(status("71 changes shown")).toExist();

        yield* app.expect(changeOf("Flag 1")).toBeAbsent();
      })
    );
  }
);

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

      yield* app.expect(showNew).toExist();

      yield* app.expect(changeOf("Flag 3")).toBeAbsent();

      yield* app.click(showNew);

      yield* app.expect(changeOf("Flag 3")).toBeFocused();

      yield* app.expect(showNew).toBeAbsent();
    })
  );
});

const updated = (index: number, projectId: typeof kiosk.id) =>
  entryOf(
    index,
    AuditEventSchema.cases["flag.updated"].make({
      projectId,
      flagId: flagOf(index).id,
      key: flagOf(index).key,
    })
  );

const twoProjects = browserAt("/projects/kiosk/audit-log", {
  isSignedIn: true,
  log: logOf([
    updated(1, kiosk.id),
    updated(2, bakery.id),
    updated(3, bakery.id),
  ]),
  projects: [kiosk, bakery],
});

layer(twoProjects)("the log of the next project", (it) => {
  it.effect("shows all entries, also the ones that are newer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(status("1 change shown")).toExist();

      yield* goToAuditLog(bakery);

      yield* app.expect(status("2 changes shown")).toExist();
    })
  );
});
