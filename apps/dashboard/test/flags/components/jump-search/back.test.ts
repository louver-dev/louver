import { expect, layer } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import { browserAt, openApp, savedPage } from "#test/setup/browser.ts";
import { kiosk } from "#test/setup/kiosk.ts";

const { role } = HtmlLocator;
const search = role("combobox", { name: "Go to a flag" });
const checkout = flagOf(1);

const flagPage = browserAt("/projects/kiosk/flags/flag-1", {
  flags: [checkout],
  isSignedIn: true,
});

const openSearch = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.click(search);

  yield* app.expect(search).toHaveAttribute("aria-expanded", "true");
});

layer(flagPage, { buildPerTest: true })("the search after Back", (it) => {
  it.effect("is closed, and keeps none of the flags that it knew", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* router.push(
        AppRoute.Segments({ params: { projectKey: kiosk.key } })
      );

      yield* openSearch(app);

      yield* app.expect(role("option", { name: /flag-1/u })).toExist();

      yield* router.push(AppRoute.Flags({ params: { projectKey: kiosk.key } }));

      yield* app.expect(search).toBeAbsent();

      yield* router.back;

      yield* app.expect(search).toHaveAttribute("aria-expanded", "false");

      const saved = yield* savedPage;

      expect(saved).toContain("JumpSearch");

      expect(saved).not.toContain(checkout.name);
    })
  );

  it.effect("is closed between two views of a flag", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;

      yield* router.push(
        AppRoute.Flag({
          params: { flagKey: checkout.key, projectKey: kiosk.key },
          search: { view: "history" },
        })
      );

      yield* openSearch(app);

      yield* router.back;

      yield* app.expect(search).toHaveAttribute("aria-expanded", "false");
    })
  );
});
