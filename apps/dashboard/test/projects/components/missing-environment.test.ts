import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";

const heading = (name: string) => HtmlLocator.role("heading", { name });

for (const { asked, path, search, title } of [
  {
    asked: "query=new",
    path: "/projects/kiosk/flags",
    search: "query=new",
    title: "Flags",
  },
  {
    asked: "view=history&revision=1",
    path: flagPage,
    search: "view=history",
    title: "New checkout",
  },
]) {
  const unknown = browserAt(`${path}?env=old&${asked}`, withNewCheckout);

  layer(unknown, { buildPerTest: true })(
    `${path} in an environment that does not exist`,
    (it) => {
      it.effect("says so, and leads to the first environment", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app
            .expect(heading("This environment does not exist"))
            .toExist();

          yield* app.expect(heading(title)).toBeAbsent();

          yield* app
            .expect(HtmlLocator.role("link", { name: "Show Production" }))
            .toHaveAttribute("href", `${path}?env=production&${search}`);
        })
      );
    }
  );
}
