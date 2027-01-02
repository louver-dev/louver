import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, comeBack, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { currentDraft, flagSwitch } from "#test/setup/pages/flag-editor.ts";
import { lossOfDrafts, signOut } from "#test/setup/pages/signing-out.ts";

const { label, role } = HtmlLocator;

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the drafts of a project that the person deletes",
  (it) => {
    it.effect("are gone with it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const deletion = role("button", { name: "Delete project" });
        const dialog = role("dialog");

        yield* app.click(role("switch", { name: "The flag is on" }));

        yield* leaveFor("/projects/kiosk/settings?view=project");

        yield* app.click(deletion);

        yield* app.type(label("Enter kiosk to delete it"), "kiosk");

        yield* app.click(Locator.inside(dialog, deletion));

        yield* app.expect(dialog).toBeAbsent();

        yield* signOut(app);

        yield* app.expect(lossOfDrafts).toBeAbsent();
      })
    );
  }
);

const staging = `${flagPage}?env=staging`;

const asAdmin = {
  ...withNewCheckout,
  members: [{ projectId: kiosk.id, role: "admin" as const, userId: jonas.id }],
  user: jonas,
};

const refusals = [
  {
    ask: Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
      yield* chooseAction(app, "Staging", "Delete");

      yield* app.type(label("Enter staging to delete it"), "staging");
    }),
    confirm: role("button", { name: "Delete environment" }),
    request: "to delete their environment",
    view: "",
  },
  {
    ask: Effect.fnUntraced(function* (app: Effect.Success<typeof openApp>) {
      yield* app.click(role("button", { name: "Delete project" }));

      yield* app.type(label("Enter kiosk to delete it"), "kiosk");
    }),
    confirm: role("button", { name: "Delete project" }).pipe(
      Locator.inside(role("dialog"))
    ),
    request: "to delete the project",
    view: "?view=project",
  },
  {
    ask: (app: Effect.Success<typeof openApp>) =>
      app.click(role("button", { name: `Remove: ${jonas.name}` })),
    confirm: role("button", { name: "Leave project" }),
    request: "to leave the project",
    view: "?view=members",
  },
];

layer(browserAt(staging, asAdmin), { buildPerTest: true })(
  "the drafts of a project that the server hides for a moment",
  (it) => {
    it.effect.each(refusals)(
      "are still there after the request $request",
      ({ ask, confirm, view }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(flagSwitch);

          yield* leaveFor(`/projects/kiosk/settings${view}`);

          yield* ask(app);

          yield* Ref.set(mood, "closed");

          yield* app.click(confirm);

          yield* Ref.set(mood, "well");

          yield* TestClock.adjust("2 minutes");

          yield* comeBack;

          yield* leaveFor(staging);

          yield* app.expect(currentDraft).toExist();
        })
    );

    it.effect("are gone after the person left the project", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(flagSwitch);

        yield* leaveFor("/projects/kiosk/settings?view=members");

        yield* app.click(role("button", { name: `Remove: ${jonas.name}` }));

        yield* app.click(role("button", { name: "Leave project" }));

        yield* signOut(app, jonas.name);

        yield* app.expect(lossOfDrafts).toBeAbsent();
      })
    );
  }
);
