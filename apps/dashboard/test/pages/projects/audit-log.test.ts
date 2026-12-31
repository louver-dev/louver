import { expect, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, mira, production, staging } from "#test/setup/kiosk.ts";
import type { Start } from "#test/setup/louver.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";

const { role } = HtmlLocator;

const address = "/projects/kiosk/audit-log";

const limited = (environment: typeof production) =>
  AuditEventSchema.cases["environment.adminsOnlySet"].make({
    adminsOnly: true,
    environmentId: environment.id,
    key: environment.key,
    projectId: kiosk.id,
  });

const log = logOf([
  entryOf(1, limited(production), { actorId: jonas.id }),
  entryOf(2, limited(staging)),
  entryOf(3, AuditEventSchema.cases["user.created"].make({ userId: mira.id })),
]);

const pageAt = (search: string, start: Start = {}) =>
  browserAt(`${address}${search}`, { log, isSignedIn: true, ...start });

const wholeLog = (start: Start = {}) =>
  browserAt("/audit-log", { log, isSignedIn: true, ...start });

const byJonas = Locator.text(
  "Jonas Öztürk limited changes in Production to admins."
);

const byLena = Locator.text(
  "Lena Hofmann limited changes in Staging to admins."
);

const filter = (name: string) =>
  role("button", { name }).pipe(
    Locator.inside(role("group", { name: "Filter" }))
  );

layer(pageAt(""))("the filters of the audit log", (it) => {
  it.effect("keep the picks in the address, and leave the rest out", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.click(filter("Person"));

      yield* app.click(role("checkbox", { name: "Jonas Öztürk" }));

      yield* app.expect(byJonas).toExist();

      yield* app.expect(byLena).toBeAbsent();

      yield* app.click(filter("Environment"));

      yield* app.click(role("checkbox", { name: "Staging" }));

      yield* app.expect(role("heading", { name: "No change found" })).toExist();

      expect(router.location().url).toBe(`${address}?env=staging&person=jonas`);

      yield* app.click(role("checkbox", { name: "Production" }));

      yield* app.expect(byJonas).toExist();
    })
  );
});

layer(pageAt(""))("the filters of the audit log on a phone", (it) => {
  it.effect("have the people in one sheet", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(role("button", { name: "Filter" }));

      yield* app.expect(role("checkbox", { name: "Jonas Öztürk" })).toExist();
    })
  );
});

layer(pageAt("?person=jonas"))("a link to the changes of one person", (it) => {
  it.effect("has their name in the filter", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(filter("Person, Jonas Öztürk")).toExist();
    })
  );
});

layer(pageAt("?env=deleted-long-ago"))("a filter without a hit", (it) => {
  it.effect("shows no change until the person removes it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.expect(byLena).toBeAbsent();

      yield* app.click(role("button", { name: "Remove filters" }));

      yield* app.expect(byLena).toExist();

      yield* app.expect(role("region", { name: "Changes" })).toBeFocused();

      expect(router.location().url).toBe(address);
    })
  );
});

layer(pageAt("", { log: logOf([]) }))("an empty log", (it) => {
  it.effect("says that nobody has changed anything yet", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("heading", { name: "No change yet" })).toExist();
    })
  );
});

const account = Locator.text(
  "Lena Hofmann created an account for Mira Baumann."
);

const inKiosk = Locator.text(
  "Lena Hofmann limited changes in Staging in the project Kiosk to admins."
);

const whole = role("link", { name: "Everything" });

layer(pageAt("?env=production"))("the scope of the log", (it) => {
  it.effect("leads to the whole installation, without the environments", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(byJonas).toExist();

      yield* app.expect(whole).toHaveAttribute("href", "/audit-log");
    })
  );
});

layer(wholeLog())("the log of the installation", (it) => {
  it.effect("shows accounts too, and the project of each change", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(account).toExist();

      yield* app.expect(inKiosk).toExist();

      yield* app.expect(filter("About")).toExist();

      yield* app.expect(filter("Environment")).toBeAbsent();
    })
  );
});

layer(pageAt("", { user: jonas }))("a person who is no owner", (it) => {
  it.effect("sees only the project", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(byLena).toExist();

      yield* app.expect(account).toBeAbsent();

      yield* app.expect(whole).toBeAbsent();
    })
  );
});

layer(wholeLog({ projects: [] }))("an installation without a project", (it) => {
  it.effect("leads its owner to the log", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(role("link", { name: "Audit log" }))
        .toHaveAttribute("href", "/audit-log");

      yield* app.expect(account).toExist();

      yield* app.expect(whole).toBeAbsent();
    })
  );
});
