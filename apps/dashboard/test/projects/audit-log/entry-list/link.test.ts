import { expect, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt, goToAuditLog, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const { role } = HtmlLocator;

const address = "/projects/kiosk/audit-log";

const changeOf = (number: number, projectId = kiosk.id) =>
  entryOf(
    number,
    AuditEventSchema.cases["flag.updated"].make({
      flagId: flagOf(number).id,
      key: flagOf(number).key,
      projectId,
    })
  );

const changes = Arr.makeBy(70, (index) => changeOf(index + 1));
const ofBakery = changeOf(80, bakery.id);

const start = {
  flags: Arr.map(changes, (_, index) => flagOf(index + 1)),
  isSignedIn: true,
  log: logOf([...changes, ofBakery]),
  projects: [kiosk, bakery],
};

const linkedTo = ({ id }: typeof ofBakery, page = address) =>
  browserAt(`${page}?entry=${id}`, start);

const shown = (text: string) => Locator.and(role("status"), Locator.text(text));

const region = role("region", { name: "Changes" });

const first = Locator.make("the first change", (root) =>
  Arr.take(Locator.all(root, role("listitem").pipe(Locator.inside(region))), 1)
);

const flag10 = role("link", { name: "Flag 10" }).pipe(Locator.inside(first));

const current = Locator.attr("aria-current", "true").pipe(
  Locator.inside(region)
);

const newest = role("link", { name: "Show the newest changes" });
const missing = role("heading", { name: "Change not found" });

layer(linkedTo(changeOf(10)), { buildPerTest: true })(
  "a link to an old change",
  (it) => {
    it.effect("begins at the change, and the older ones follow", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(shown("10 changes shown")).toExist();

        yield* app.expect(flag10).toExist();

        yield* app
          .expect(current)
          .toHaveAttribute("href", `${address}?entry=${changeOf(10).id}`);

        yield* app
          .expect(Locator.text("There are no older changes."))
          .toExist();

        yield* app
          .expect(role("link", { name: "Everything" }))
          .toHaveAttribute("href", "/audit-log");
      })
    );

    it.effect("stays there when somebody changes something else", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(shown("10 changes shown")).toExist();

        yield* Ref.update(start.log, (log) => [...log, changeOf(71)]);

        yield* TestHost.setVisible(false);

        yield* TestClock.adjust("6 seconds");

        yield* TestHost.setVisible(true);

        yield* app.expect(shown("10 changes shown")).toExist();

        yield* app.expect(role("button", { name: /new change/u })).toBeAbsent();
      })
    );

    it.effect("leads to the newest changes, and Back leads here again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* goToAuditLog(kiosk);

        yield* app.expect(shown("50 changes shown")).toExist();

        yield* app.expect(newest).toBeAbsent();

        yield* router.back;

        yield* app.expect(flag10).toExist();
      })
    );

    it.effect("gives way to a filter", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.click(role("button", { name: "Person" }));

        yield* app.click(role("checkbox", { name: "Lena Hofmann" }));

        yield* app.expect(shown("50 changes shown")).toExist();

        expect(router.location().url).toBe(`${address}?person=lena`);
      })
    );
  }
);

layer(linkedTo(changeOf(60)))("a link with many older changes", (it) => {
  it.effect("leads on to all of them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Show older" }));

      yield* app.expect(shown("60 changes shown")).toExist();
    })
  );
});

layer(linkedTo(ofBakery))("a link to a change of another project", (it) => {
  it.effect(
    "says that this log does not have it, and leads to the newest",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const mood = yield* ServerMood;

        yield* app.expect(missing).toExist();

        yield* app.expect(first).toBeAbsent();

        yield* app.expect(newest).toHaveAttribute("href", address);

        yield* Ref.set(mood, "late");

        yield* goToAuditLog(kiosk);

        yield* app
          .expect(role("heading", { name: "No change yet" }))
          .toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(shown("50 changes shown")).toExist();
      })
  );
});

layer(linkedTo(ofBakery, "/audit-log"))(
  "a link in the log of the installation",
  (it) => {
    it.effect("finds the changes of every project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(shown("50 changes shown")).toExist();

        yield* app
          .expect(current)
          .toHaveAttribute("href", `/audit-log?entry=${ofBakery.id}`);

        yield* app.expect(newest).toHaveAttribute("href", "/audit-log");
      })
    );
  }
);

layer(browserAt("/audit-log", start))(
  "the log of a project after that of the installation",
  (it) => {
    it.effect("shows no change of another project while it loads", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        const change = Locator.attr(
          "datetime",
          ofBakery.createdAt.toISOString()
        );

        yield* app.expect(shown("50 changes shown")).toExist();

        yield* app.expect(change).toExist();

        yield* Ref.set(mood, "late");

        yield* goToAuditLog(kiosk);

        yield* app.expect(change).toBeAbsent();

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(shown("50 changes shown")).toExist();
      })
    );
  }
);

layer(browserAt(`${address}?entry=yesterday`, start))(
  "a link that is no link to a change",
  (it) => {
    it.effect("shows the newest changes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(shown("50 changes shown")).toExist();

        yield* app.expect(newest).toBeAbsent();
      })
    );
  }
);
