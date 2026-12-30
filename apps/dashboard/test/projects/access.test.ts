import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { loseAccess } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { ServerCalls, ServerMood } from "#test/setup/louver/server-mood.ts";
import type { Mood } from "#test/setup/louver/server-mood.ts";
import {
  createNightCheckout,
  flagPage,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { currentDraft, flagSwitch } from "#test/setup/pages/flag-editor.ts";

const { label, role } = HtmlLocator;

const flagsUrl = "/projects/kiosk/flags";

const heading = (name: string) => role("heading", { name });
const lostPage = heading("This page cannot load");
const missingPage = heading("This page does not exist");
const retry = role("button", { name: "Try again" });
const jumpSearch = role("combobox", { name: "Go to a flag" });
const projectName = label("Name", { exact: false });
const flag = role("link", { name: "New checkout" });

const checksIn = (calls: readonly string[]) =>
  Arr.countBy(calls, (call) => call === "projects.list");

const feel = (mood: Mood) =>
  Effect.flatMap(ServerMood, (server) => Ref.set(server, mood));

layer(browserAt("/profile", withNewCheckout), { buildPerTest: true })(
  "a project that the server refuses while the check gets lost",
  (it) => {
    it.effect.each([
      { address: flagsUrl, title: "Flags" },
      { address: flagPage, title: "New checkout" },
      { address: "/projects/kiosk/segments", title: "Segments" },
      { address: "/projects/kiosk/settings", title: "Settings" },
      { address: "/projects/kiosk/audit-log", title: "Audit log" },
    ])(
      "shows nothing of $address until the server is back",
      ({ address, title }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const router = yield* Router.Router;

          yield* router.navigate(address);

          yield* app.expect(heading(title)).toExist();

          yield* loseAccess;

          yield* app.expect(heading(title)).toBeAbsent();

          yield* app.expect(lostPage).toExist();

          yield* feel("well");

          yield* app.click(retry);

          yield* TestClock.adjust("1 second");

          yield* app.expect(heading(title)).toExist();
        })
    );
  }
);

layer(browserAt(flagsUrl, withNewCheckout), { buildPerTest: true })(
  "a project that the server refuses again after each check",
  (it) => {
    it.effect(
      "shows an error until the person tries again, and then stays current",
      () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const calls = yield* ServerCalls;

          yield* app.expect(flag).toExist();

          yield* feel("barred");

          yield* TestClock.adjust("1 minute");

          yield* app.expect(lostPage).toExist();

          yield* app.expect(flag).toBeAbsent();

          const before = yield* Ref.get(calls);

          yield* TestClock.adjust("10 minutes");

          const after = yield* Ref.get(calls);

          expect(checksIn(after)).toBe(checksIn(before));

          yield* feel("well");

          yield* app.click(retry);

          yield* TestClock.adjust("1 second");

          yield* app.expect(flag).toExist();

          yield* createNightCheckout;

          yield* app.expect(role("link", { name: "Night checkout" })).toExist();
        })
    );
  }
);

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "a draft in a project that the server refuses",
  (it) => {
    it.effect("is still there when the person can see the project again", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* app.expect(currentDraft).toExist();

        yield* loseAccess;

        yield* app.expect(currentDraft).toBeAbsent();

        yield* feel("well");

        yield* app.click(retry);

        yield* TestClock.adjust("1 second");

        yield* app.expect(currentDraft).toExist();
      })
    );
  }
);

layer(browserAt(flagsUrl, { ...withNewCheckout, projects: [] }), {
  buildPerTest: true,
})("a project that the person cannot see", (it) => {
  it.effect("does not exist for them", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(missingPage).toExist();

      yield* comeBack;

      yield* app.expect(missingPage).toExist();
    })
  );
});

layer(browserAt("/new-project", withNewCheckout), { buildPerTest: true })(
  "a page without a project, when the server refuses the last one",
  (it) => {
    it.effect("keeps what the person typed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(projectName, "Corner shop");

        yield* feel("closed");

        yield* app.click(jumpSearch);

        yield* app.expect(jumpSearch).toBeAbsent();

        yield* app.expect(projectName).toHaveValue("Corner shop");
      })
    );
  }
);
