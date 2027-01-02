import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, lena } from "#test/setup/kiosk.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { chooseAction } from "#test/setup/pages/environment-menu.ts";
import { nameNewKey } from "#test/setup/pages/sdk-keys.ts";

const { label, role } = HtmlLocator;

const inDialog = Locator.inside(role("dialog"));

const demotedAt = (view: string) =>
  browserAt(`/projects/kiosk/settings${view}`, {
    isRefusing: true,
    isSignedIn: true,
    members: [
      { projectId: kiosk.id, role: "admin", userId: lena.id },
      { projectId: kiosk.id, role: "admin", userId: jonas.id },
    ],
    user: { ...lena, owner: false },
  });

layer(demotedAt(""), { buildPerTest: true })(
  "the environments for an admin who became a viewer",
  (it) => {
    it.effect("have the focus after the dialog closes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* chooseAction(app, "Staging", "Rename");

        yield* app.type(label("Name"), "Rehearsal");

        yield* app.click(button("Save name"));

        yield* app.click(button("Cancel"));

        yield* app.expect(button("Actions for Staging")).toBeAbsent();

        yield* app.expect(heading("Environments")).toBeFocused();
      })
    );

    it.effect("lose the switch after the server refuses it", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const change = role("switch", { name: /in Production$/u });

        yield* app.click(change);

        yield* app.expect(change).toBeAbsent();
      })
    );
  }
);

layer(demotedAt("?view=sdk-keys"), { buildPerTest: true })(
  "the SDK keys for an admin who became a viewer",
  (it) => {
    it.effect("have the focus after the dialog closes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* nameNewKey(app, "Till");

        yield* app.click(button("Create key"));

        yield* app.click(button("Cancel"));

        yield* app.expect(heading("SDK keys")).toBeFocused();
      })
    );
  }
);

layer(demotedAt("?view=members"), { buildPerTest: true })(
  "the members for an admin who became a viewer",
  (it) => {
    it.effect("have the focus after the question closes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Remove: Jonas Öztürk"));

        yield* app.click(button("Remove"));

        yield* app.click(button("Cancel"));

        yield* app.expect(heading("Members 2")).toBeFocused();
      })
    );
  }
);

layer(demotedAt("?view=project"), { buildPerTest: true })(
  "the project for an admin who became a viewer",
  (it) => {
    it.effect("loses the question and its button", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete project"));

        yield* app.type(label("Enter kiosk to delete it"), "kiosk");

        yield* app.click(button("Delete project").pipe(inDialog));

        yield* app.expect(role("dialog")).toBeAbsent();

        yield* app.expect(button("Delete project")).toBeAbsent();
      })
    );
  }
);
