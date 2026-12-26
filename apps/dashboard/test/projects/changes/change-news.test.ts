import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { jonas, kiosk, lena } from "../../setup/kiosk.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const title = (name: string) => role("heading", { name });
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

        yield* app.click(button("Actions for Staging"));

        yield* app.click(role("menuitem", { name: "Rename" }));

        yield* app.type(label("Name"), "Rehearsal");

        yield* app.click(button("Save name"));

        yield* app.click(button("Cancel"));

        yield* app.expect(button("Actions for Staging")).toBeAbsent();

        yield* app.expect(title("Environments")).toBeFocused();
      })
    );

    it.effect("have the focus after the switch is gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(
          role("switch", { name: "Only admins change flags in Production" })
        );

        yield* app.expect(title("Environments")).toBeFocused();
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

        yield* app.click(button("New SDK key"));

        yield* app.type(label("Name", { exact: false }), "Till");

        yield* app.click(button("Create key"));

        yield* app.click(button("Cancel"));

        yield* app.expect(title("SDK keys")).toBeFocused();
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

        yield* app.expect(title("Members")).toBeFocused();
      })
    );
  }
);

layer(demotedAt("?view=project"), { buildPerTest: true })(
  "the project for an admin who became a viewer",
  (it) => {
    it.effect("has the focus after the question is gone", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Delete project"));

        yield* app.type(label("Enter kiosk to delete it"), "kiosk");

        yield* app.click(button("Delete project").pipe(inDialog));

        yield* app.expect(button("Delete project")).toBeAbsent();

        yield* app.expect(title("Name")).toBeFocused();
      })
    );
  }
);
