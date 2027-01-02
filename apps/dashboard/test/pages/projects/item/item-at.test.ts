import { assert, describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { PageLoads, browserAt, openApp } from "#test/setup/browser.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";

const { label } = HtmlLocator;

type App = Effect.Success<typeof openApp>;

describe.each([
  {
    confirm: Effect.fnUntraced(function* (app: App) {
      yield* app.type(label("Enter flag-1 to delete it"), "flag-1");

      yield* app.click(button("Delete flag"));
    }),
    list: "Flags",
    page: "/projects/kiosk/flags/flag-1?env=staging",
    thing: "a flag",
    url: "/projects/kiosk/flags?env=staging",
  },
  {
    confirm: (app: App) => app.click(button("Delete segment")),
    list: "Segments",
    page: "/projects/kiosk/segments/beta?env=staging",
    thing: "a segment",
    url: "/projects/kiosk/segments?env=staging",
  },
])("the deletion of $thing", ({ confirm, list, page, url }) => {
  layer(browserAt(page, withNewCheckout))("that the person confirms", (it) => {
    it.effect("leads to the list in the same environment", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* app.click(button("Delete"));

        yield* confirm(app);

        yield* app.expect(heading(list)).toExist();

        assert.strictEqual(loads.current().url, url);
      })
    );
  });
});
