import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { linkToken } from "#test/setup/louver/people.ts";
import { passphrase } from "#test/setup/louver/session.ts";

const heading = (name: string) => HtmlLocator.role("heading", { name });
const field = HtmlLocator.label("New password", { exact: false });
const save = HtmlLocator.role("button", { name: "Save password" });

const visit = browserAt(`/set-password#${linkToken}`);

layer(visit, { buildPerTest: true })("a link for a password", (it) => {
  it.effect("saves a password that is long enough, and goes to sign-in", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(field, "fourteen chars");

      yield* app.click(save);

      yield* app
        .expect(HtmlLocator.role("alert"))
        .toHaveText("One character is missing.");

      yield* app.type(field, passphrase);

      yield* app.click(save);

      yield* app.expect(heading("Sign in")).toExist();

      yield* app
        .expect(Locator.text("Your password is saved. Sign in with it now."))
        .toExist();
    })
  );
});

const oldLink = browserAt("/set-password#old");

layer(oldLink, { buildPerTest: true })("an old link", (it) => {
  it.effect("tells the user to ask for a new one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(field, passphrase);

      yield* app.click(save);

      yield* app.expect(heading("This link does not work any more")).toExist();
    })
  );
});
