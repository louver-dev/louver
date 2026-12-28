import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { claudeTwice, releaseToken } from "../../setup/louver/access.ts";
import { passphrase } from "../../setup/louver/session.ts";

const alert = HtmlLocator.role("alert");
const button = (name: string) => HtmlLocator.role("button", { name });
const current = HtmlLocator.label("Current password");
const next = HtmlLocator.label("New password", { exact: false });
const newPassphrase = "another horse battery";
const changed = Locator.text("Password changed.");

const question = HtmlLocator.role("alertdialog", {
  name: "Change password?",
});

const inQuestion = (name: string) => Locator.inside(question, button(name));
const submit = button("Change password");

const otherBrowser = Ref.makeUnsafe(true);

const connected = browserAt("/profile", {
  otherBrowser,
  access: { assistants: claudeTwice, tokens: [releaseToken] },
  isSignedIn: true,
});

layer(connected, { buildPerTest: true })("ChangePassword", (it) => {
  it.effect(
    "says what a new password ends, and signs out the other browsers after a yes",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* Ref.set(otherBrowser, true);

        yield* app.click(submit);

        yield* app.expect(alert).toHaveCount(2);

        yield* app.type(current, passphrase);

        yield* app.type(next, "too short");

        yield* app.expect(alert).toHaveText("6 characters are missing.");

        yield* app.type(next, newPassphrase);

        yield* app.click(submit);

        yield* app
          .expect(
            Locator.text(
              "2 assistants will be disconnected. One token will be deleted."
            )
          )
          .toExist();

        yield* app.click(inQuestion("Cancel"));

        yield* app.expect(changed).toBeAbsent();

        const before = yield* Ref.get(otherBrowser);

        assert.isTrue(before);

        yield* app.click(submit);

        yield* app.click(inQuestion("Change password"));

        yield* app.expect(changed).toExist();

        const after = yield* Ref.get(otherBrowser);

        assert.isFalse(after);

        yield* app.expect(current).toHaveValue("");

        yield* app.expect(next).toHaveValue("");
      })
  );
});

layer(browserAt("/profile", { isSignedIn: true }), { buildPerTest: true })(
  "a new password without assistants and tokens",
  (it) => {
    it.effect("needs the right current one, and no question", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(current, "a wrong password");

        yield* app.type(next, newPassphrase);

        yield* app.click(submit);

        yield* app
          .expect(alert)
          .toHaveText("This is not your current password.");

        yield* app.type(current, passphrase);

        yield* app.click(submit);

        yield* app.expect(changed).toExist();
      })
    );
  }
);
