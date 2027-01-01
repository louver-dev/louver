import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "#test/setup/browser.ts";

const settings = "/projects/kiosk/settings";
const signedIn = { isSignedIn: true };
const linkTo = (name: string) => HtmlLocator.role("link", { name });

layer(browserAt(`${settings}?env=staging&query=x7Qa&view=sdk-keys`, signedIn))(
  "the links from a search for an SDK key",
  (it) => {
    it.effect("keep it in another environment, and lead to all members", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(linkTo("Production"))
          .toHaveAttribute(
            "href",
            `${settings}?env=production&query=x7Qa&view=sdk-keys`
          );

        yield* app
          .expect(linkTo("Members"))
          .toHaveAttribute("href", `${settings}?env=staging&view=members`);
      })
    );
  }
);
