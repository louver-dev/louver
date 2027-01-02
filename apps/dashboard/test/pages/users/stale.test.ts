import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "#test/setup/away.ts";
import { browserAt, openUsers } from "#test/setup/browser.ts";
import { passphrase } from "#test/setup/louver/session/session.ts";
import { appCode } from "#test/setup/louver/session/two-factor.ts";
import { button } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

const mira = role("row", { name: /Mira Baumann/u });
const isOn = role("cell", { name: "On" });

const inDialog = (inside: ReturnType<typeof button>) =>
  Locator.inside(role("dialog"), inside);

layer(browserAt("/users", { isSignedIn: true }), { buildPerTest: true })(
  "the list of users after a change on another page",
  (it) => {
    it.effect("has the new role in a project", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(mira).toHaveText(/Viewer in Kiosk/u);

        yield* leaveFor("/projects/kiosk/settings?view=members");

        yield* app.change(label("Role of Mira Baumann"), "admin");

        yield* leaveFor("/users");

        yield* app.expect(mira).toHaveText(/Admin in Kiosk/u);
      })
    );

    it.effect("knows that somebody has two-factor authentication", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(mira).toExist();

        yield* app.expect(isOn).toBeAbsent();

        yield* leaveFor("/profile");

        yield* app.click(button("Turn on"));

        yield* app.type(inDialog(label("Current password")), passphrase);

        yield* app.click(inDialog(button("Continue")));

        yield* app.type(label("Code from the app"), appCode);

        yield* app.click(inDialog(button("Turn on")));

        yield* app.click(button("Done"));

        yield* leaveFor("/users");

        yield* app.expect(isOn).toExist();
      })
    );
  }
);
