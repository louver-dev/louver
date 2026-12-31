import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openUsers } from "#test/setup/browser.ts";
import { mira } from "#test/setup/kiosk.ts";
import { button, heading, menuItem } from "#test/setup/pages/by-name.ts";

layer(browserAt("/users", { isSignedIn: true, sendsMails: true }))(
  "a link for a new password by mail",
  (it) => {
    it.effect("goes to the user, and the dialog says so", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button(`Actions for ${mira.name}`));

        yield* app.click(menuItem("Link for a new password"));

        yield* app.click(button("Create link"));

        yield* app.expect(heading(`New password for ${mira.name}`)).toExist();

        yield* app
          .expect(
            Locator.text(`Louver sends the link to ${mira.email}.`, {
              exact: false,
            })
          )
          .toExist();
      })
    );
  }
);
