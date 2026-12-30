import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openUsers } from "#test/setup/browser.ts";
import { jonas, lena, mira } from "#test/setup/kiosk.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const isOn = HtmlLocator.role("cell", { name: "On" });

const turnOff = HtmlLocator.role("menuitem", {
  name: "Turn off two-factor authentication",
});

const owner = Struct.assign(lena, { twoFactorEnabled: true });

const users = browserAt("/users", {
  isSignedIn: true,
  people: [Struct.assign(jonas, { twoFactorEnabled: true }), mira, owner],
  user: owner,
});

layer(users, { buildPerTest: true })(
  "two-factor authentication in the list of users",
  (it) => {
    it.effect("goes off for somebody else after a yes", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.expect(isOn).toHaveCount(2);

        yield* app.click(button("Actions for Jonas Öztürk"));

        yield* app.click(turnOff);

        yield* app.click(
          Locator.inside(
            HtmlLocator.role("alertdialog", {
              name: "Turn off two-factor authentication for Jonas Öztürk?",
            }),
            button("Turn off")
          )
        );

        yield* app
          .expect(
            Locator.text("Two-factor authentication is off for Jonas Öztürk.")
          )
          .toExist();

        yield* app.expect(isOn).toHaveCount(1);
      })
    );

    it.effect("is no action for somebody without it", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button("Actions for Mira Baumann"));

        yield* app.expect(turnOff).toBeAbsent();
      })
    );
  }
);
