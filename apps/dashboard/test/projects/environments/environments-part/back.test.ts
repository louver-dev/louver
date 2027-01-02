import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { kiosk, staging } from "#test/setup/kiosk.ts";
import { button } from "#test/setup/pages/by-name.ts";

layer(browserAt("/projects/kiosk/settings", { isSignedIn: true }))(
  "the menu of an environment",
  (it) => {
    it.effect("is closed after Back", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;
        const menu = button("Actions for Staging");

        yield* router.push(
          AppRoute.Settings({
            params: { projectKey: kiosk.key },
            search: { env: staging.key },
          })
        );

        yield* app.click(menu);

        yield* app.expect(menu).toHaveAttribute("aria-expanded", "true");

        yield* router.back;

        yield* app.expect(menu).toHaveAttribute("aria-expanded", "false");
      })
    );
  }
);
