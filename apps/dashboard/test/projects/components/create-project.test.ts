import { assert, layer } from "@effect/vitest";
import { AuditEventSchema } from "@louver/contracts/audit/event";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor, leaveWhileSaving } from "#test/setup/away.ts";
import { alert, browserAt, openApp } from "#test/setup/browser.ts";
import { bakery, kiosk, lena } from "#test/setup/kiosk.ts";
import { entryOf, logOf } from "#test/setup/louver/audit-log.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { heading } from "#test/setup/pages/by-name.ts";

const checkbox = (name: string) => HtmlLocator.role("checkbox", { name });
const key = HtmlLocator.label("Key", { exact: false });
const name = HtmlLocator.label("Name");
const submit = HtmlLocator.role("button", { name: "Create project" });

const empty = { isSignedIn: true, projects: [] };

layer(browserAt("/", empty), { buildPerTest: true })(
  "an installation without a project",
  (it) => {
    it.effect("creates the first project and opens it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(name, "Other");

        yield* app.type(key, "my kiosk");

        yield* app.click(submit);

        yield* app
          .expect(alert)
          .toHaveText(
            "Use letters, digits, dots, underscores and hyphens. Start with a letter or a digit."
          );

        yield* app.type(key, kiosk.key);

        yield* app.click(submit);

        yield* app
          .expect(alert)
          .toHaveText("Another project already has this key.");

        yield* app.type(name, kiosk.name);

        yield* app.click(submit);

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("does not blame the key when the server is gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.type(name, kiosk.name);

        yield* Ref.set(mood, "gone");

        yield* app.click(submit);

        yield* app.expect(alert).toHaveText(/^Louver did not answer\./u);

        yield* app.expect(key).toHaveAttribute("aria-invalid", false);

        yield* app.type(name, "");

        yield* app.click(submit);

        yield* app.expect(Locator.text(/^Louver did not answer/u)).toBeAbsent();

        yield* app.type(name, kiosk.name);

        yield* Ref.set(mood, "well");

        yield* app.click(submit);

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("suggests a key from the name until the person writes one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(name, "Käse & Brot");

        yield* app.expect(key).toHaveValue("kaese-brot");

        yield* app.type(key, "shop");

        yield* app.type(name, "Bakery");

        yield* app.expect(key).toHaveValue("shop");

        yield* app.type(key, "");

        yield* app.type(name, "Bakery 2");

        yield* app.expect(key).toHaveValue("bakery-2");
      })
    );

    it.effect("takes no more changes while the server creates it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* app.type(name, kiosk.name);

        yield* Ref.set(mood, "late");

        yield* app.click(submit);

        yield* app.expect(HtmlLocator.role("status")).toHaveText("One moment");

        yield* app.type(name, "Typed too late");

        yield* app.expect(name).toHaveValue(kiosk.name);

        yield* app.submit(name);

        yield* TestClock.adjust("11 seconds");

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("11 seconds");

        yield* app.expect(heading("Flags")).toExist();
      })
    );

    it.effect("leads to the sign-in when the session is over", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(name, kiosk.name);

        yield* app.type(key, kiosk.key);

        yield* HttpClient.post("/louver/auth/sign-out");

        yield* app.click(submit);

        yield* app.expect(heading("Sign in")).toExist();

        yield* app.expect(alert).toBeAbsent();
      })
    );
  }
);

const owner = browserAt("/new-project", { isSignedIn: true });

layer(owner, { buildPerTest: true })("another project", (it) => {
  it.effect("starts with the environments that the owner picked", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* app.expect(heading("New project")).toExist();

      yield* app.expect(checkbox("Staging")).toBeChecked();

      yield* app.click(checkbox("Staging"));

      yield* app.expect(checkbox("Staging")).toBeChecked(false);

      yield* app.click(checkbox("Development"));

      yield* app.click(checkbox("Development"));

      yield* app.expect(checkbox("Development")).toBeChecked();

      yield* app.type(name, bakery.name);

      yield* app.click(submit);

      yield* app
        .expect(HtmlLocator.role("button", { name: "Project Bakery" }))
        .toExist();

      yield* app
        .expect(HtmlLocator.role("button", { name: "New flag" }))
        .toExist();

      yield* router.navigate("/projects/bakery/settings");

      yield* app
        .expect(HtmlLocator.role("table"))
        .toHaveText(/Developmentdevelopment.*Productionproduction/u);

      yield* app
        .expect(HtmlLocator.role("row", { name: /Staging/u }))
        .toBeAbsent();
    })
  );
});

const guest = { ...empty, user: { ...lena, owner: false } };

layer(browserAt("/", guest), { buildPerTest: true })(
  "a user without a project",
  (it) => {
    it.effect("learns whom to ask", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(heading("No project yet")).toExist();

        assert.strictEqual(app.root.head().title, "No project yet · Louver");

        yield* app.expect(submit).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/new-project", { isSignedIn: true }))(
  "the form for a new project",
  (it) => {
    it.effect("starts over after a person left the page during a save", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(name, "Night shop");

        yield* leaveWhileSaving(app, ["Create project"]);

        yield* app.expect(submit).toHaveAttribute("aria-disabled", false);

        yield* app.expect(name).toHaveValue("");

        yield* app.click(HtmlLocator.role("button", { name: /^Project/u }));

        yield* app
          .expect(HtmlLocator.role("menuitem", { name: "Night shop" }))
          .toExist();
      })
    );
  }
);

const first = entryOf(
  1,
  AuditEventSchema.cases["project.created"].make({
    key: kiosk.key,
    projectId: kiosk.id,
  })
);

const created = entryOf(
  2,
  AuditEventSchema.cases["project.created"].make({
    key: bakery.key,
    projectId: bakery.id,
  })
);

const log = logOf([first]);

layer(browserAt("/audit-log", { isSignedIn: true, log }))(
  "the log of the installation after a new project",
  (it) => {
    it.effect("offers the new entry at once", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(Locator.text(/created the project/u)).toExist();

        yield* leaveFor("/new-project");

        yield* Ref.set(log, [created, first]);

        yield* app.type(name, bakery.name);

        yield* app.click(submit);

        yield* app.expect(heading("Flags")).toExist();

        yield* leaveFor("/audit-log");

        yield* app.click(
          HtmlLocator.role("button", { name: "Show 1 new change" })
        );

        yield* app
          .expect(HtmlLocator.role("link", { name: bakery.name }))
          .toExist();
      })
    );
  }
);
