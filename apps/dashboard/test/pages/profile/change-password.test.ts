import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "../../setup/away.ts";
import {
  alert,
  browserAt,
  goToAuditLog,
  openApp,
} from "../../setup/browser.ts";
import { kiosk } from "../../setup/kiosk.ts";
import { claudeTwice, releaseToken } from "../../setup/louver/access.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { passphrase } from "../../setup/louver/session.ts";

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

const enterPasswords = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>
) {
  yield* app.type(current, passphrase);

  yield* app.type(next, newPassphrase);
});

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

const alsoElsewhere = Ref.makeUnsafe(true);

layer(browserAt("/profile", { isSignedIn: true, otherBrowser: alsoElsewhere }))(
  "a new password for a person who leaves the page at once",
  (it) => {
    it.effect("is saved to the end", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* enterPasswords(app);

        yield* Ref.set(mood, "late");

        yield* app.click(submit);

        yield* goToAuditLog(kiosk);

        yield* app.expect(submit).toBeAbsent();

        yield* lateAnswer;

        const isSignedInElsewhere = yield* Ref.get(alsoElsewhere);

        assert.isFalse(isSignedInElsewhere);
      })
    );
  }
);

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

    it.effect("that failed is news on the next page", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;

        yield* enterPasswords(app);

        yield* Ref.set(mood, "fading");

        yield* app.click(submit);

        yield* Ref.set(mood, "well");

        yield* leaveFor("/assistants");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^Louver did not confirm one of your changes/u))
          .toExist();
      })
    );
  }
);
