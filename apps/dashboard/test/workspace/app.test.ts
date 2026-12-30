// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Ssr from "effect/ui/html/testing/Ssr";

import { App } from "#dashboard/workspace/app.ts";
import { appProps, browserAt, openApp } from "#test/setup/browser.ts";
import { signedQuery } from "#test/setup/louver/consent.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";

it.effect(
  "the title of a tab says that the page loads, and then its name",
  () =>
    Effect.gen(function* () {
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "late");

      const { root } = yield* openApp;

      assert.strictEqual(root.head().title, "Loading · Louver");

      yield* TestClock.adjust("1 minute");

      assert.strictEqual(root.head().title, "Profile · Louver");
    }).pipe(Effect.provide(browserAt("/profile", { isSignedIn: true })))
);

it.effect.each([
  ["/", "Create your first project", { projects: [] }],
  ["/assistants", "Assistants (MCP)"],
  ["/audit-log", "Audit log"],
  [`/consent?${signedQuery}`, "Allow access?"],
  ["/new-project", "New project"],
  ["/nowhere", "This page does not exist"],
  ["/profile", "Profile"],
  ["/projects/kiosk/audit-log", "Audit log"],
  ["/projects/kiosk/flags", "Flags"],
  ["/projects/kiosk/flags?env=staging&state=off", "Flags"],
  ["/projects/kiosk/flags/flag-9", "Flag"],
  ["/projects/kiosk/segments", "Segments"],
  ["/projects/kiosk/segments/beta", "Beta testers"],
  ["/projects/kiosk/segments/beta?view=history", "Beta testers"],
  ["/projects/kiosk/segments/beta?view=uses", "Beta testers"],
  ["/projects/kiosk/settings", "Settings"],
  ["/projects/kiosk/settings?view=members", "Settings"],
  ["/projects/kiosk/settings?view=project", "Settings"],
  ["/projects/kiosk/settings?view=sdk-keys", "Settings"],
  ["/set-password", "Set a password"],
  ["/sign-in", "Sign in"],
  ["/users", "Users"],
  [flagPage, "New checkout"],
  [`${flagPage}?view=history`, "New checkout"],
  [`${flagPage}?view=variants`, "New checkout"],
] as const)(
  "the browser keeps the page of the server at %s",
  ([address, title, louver]) =>
    Effect.gen(function* () {
      const { head } = yield* appProps.pipe(
        Effect.flatMap((props) => Ssr.ssr(App, props))
      );

      assert.strictEqual(head.title, `${title} · Louver`);
    }).pipe(
      Effect.provide(
        browserAt(address, {
          ...withNewCheckout,
          ...louver,
          isSignedIn: address !== "/sign-in",
        })
      )
    )
);
