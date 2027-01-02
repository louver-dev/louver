import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, link } from "#test/setup/pages/by-name.ts";

const { label, role } = HtmlLocator;

const page = "/projects/kiosk/segments/beta";

const back = link("Segments").pipe(Locator.inside(Locator.tag("main")));

layer(
  browserAt(`${page}?env=staging&view=history&revision=1`, withNewCheckout)
)("a segment in another environment", (it) => {
  it.effect("keeps the environment in the links, but not the version", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app
        .expect(role("link", { name: /^Production/u }))
        .toHaveAttribute("href", `${page}?env=production&view=history`);

      yield* app
        .expect(back)
        .toHaveAttribute("href", "/projects/kiosk/segments?env=staging");
    })
  );
});

layer(browserAt(page, withNewCheckout))("an email as a key", (it) => {
  it.effect("leads an owner to the page that deletes it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Add keys"));

      yield* app.type(label("Keys"), "ann@example.com");

      yield* app
        .expect(link("Delete an email everywhere"))
        .toHaveAttribute("href", "/delete-key");
    })
  );
});
