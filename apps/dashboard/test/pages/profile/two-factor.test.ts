import { layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveFor } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { lena } from "../../setup/kiosk.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { passphrase } from "../../setup/louver/session.ts";
import {
  appCode,
  appKey,
  backupCodes,
  lockingCode,
  uselessCode,
} from "../../setup/louver/two-factor.ts";

const button = (name: string) => HtmlLocator.role("button", { name });

const inDialog = (name: string, inside: ReturnType<typeof button>) =>
  Locator.inside(HtmlLocator.role("dialog", { name }), inside);

const codeField = HtmlLocator.label("Code from the app");
const codes = HtmlLocator.label("Backup codes");

const password = (dialog: string) =>
  inDialog(dialog, HtmlLocator.label("Current password"));

const isOff = Locator.text("It is off.");
const isOn = Locator.text("It is on.");
const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);
const firstStep = "Turn on two-factor authentication";
const secondStep = "Connect your app";

layer(browserAt("/profile", { isSignedIn: true }), { buildPerTest: true })(
  "two-factor authentication that is off",
  (it) => {
    it.effect("goes on with the password, the app and the first code", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(isOff).toExist();

        yield* app.click(button("Turn on"));

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app
          .expect(Locator.text("Enter your current password."))
          .toExist();

        yield* app.type(password(firstStep), "a wrong password");

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app
          .expect(Locator.text("This is not your current password."))
          .toExist();

        yield* app.type(password(firstStep), passphrase);

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app
          .expect(
            HtmlLocator.role("img", {
              name: "QR code with the key for your app",
            })
          )
          .toExist();

        yield* app
          .expect(HtmlLocator.label("Key, if you cannot scan the picture"))
          .toHaveValue(appKey);

        yield* app.expect(codeField).toBeFocused();

        yield* app.type(codeField, "654321");

        yield* app.click(inDialog(secondStep, button("Turn on")));

        yield* app
          .expect(
            Locator.text(
              "Wrong code. The app shows a new one every 30 seconds."
            )
          )
          .toExist();

        yield* app.type(codeField, appCode);

        yield* app.click(inDialog(secondStep, button("Turn on")));

        yield* app.expect(codes).toHaveValue(Arr.join(backupCodes, "\n"));

        yield* app.click(button("Done"));

        yield* app.expect(codes).toBeAbsent();

        yield* app.expect(isOn).toExist();

        yield* app.expect(button("New backup codes")).toExist();
      })
    );

    it.effect("stays off if the user leaves before the first code", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Turn on"));

        yield* app.type(password(firstStep), passphrase);

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app.click(inDialog(secondStep, button("Cancel")));

        yield* app.expect(isOff).toExist();

        yield* app.click(button("Turn on"));

        yield* app.expect(password(firstStep)).toHaveValue("");
      })
    );

    it.effect("asks for nothing else until a late answer is there", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const turnOn = button("Turn on");

        yield* app.click(turnOn);

        yield* app.type(password(firstStep), passphrase);

        yield* closeEarly(app, inDialog(firstStep, button("Continue")));

        yield* app.expect(turnOn).toHaveAttribute("aria-disabled", "true");

        yield* lateAnswer;

        yield* app.click(turnOn);

        yield* app.expect(password(firstStep)).toHaveValue("");
      })
    );

    it.effect("says that nobody saw the first backup codes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Turn on"));

        yield* app.type(password(firstStep), passphrase);

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app.type(codeField, appCode);

        yield* closeEarly(app, inDialog(secondStep, button("Turn on")));

        yield* leaveFor("/assistants");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^You left before you saw your new backup/u))
          .toExist();
      })
    );

    it.effect("has no news about a first step that got lost", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const next = inDialog(firstStep, button("Continue"));

        yield* app.click(button("Turn on"));

        yield* app.type(password(firstStep), passphrase);

        yield* closeEarly(app, next, { isLost: true });

        yield* lateAnswer;

        yield* app.expect(unsaved).toBeAbsent();
      })
    );

    it.effect("ends the dialog if the key does not count any more", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Turn on"));

        yield* app.type(password(firstStep), passphrase);

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app.type(codeField, uselessCode);

        yield* app.click(inDialog(secondStep, button("Turn on")));

        yield* app.expect(codeField).toBeAbsent();

        yield* app.expect(isOff).toExist();
      })
    );

    it.effect("says when the server takes no more codes for a while", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("Turn on"));

        yield* app.type(password(firstStep), passphrase);

        yield* app.click(inDialog(firstStep, button("Continue")));

        yield* app.type(codeField, lockingCode);

        yield* app.click(inDialog(secondStep, button("Turn on")));

        yield* app
          .expect(
            Locator.text("Too many attempts. Wait a moment, then try again.")
          )
          .toExist();
      })
    );
  }
);

const on = browserAt("/profile", {
  isSignedIn: true,
  user: Struct.assign(lena, { twoFactorEnabled: true }),
});

const question = "Turn off two-factor authentication?";

const askToTurnOff = Effect.tap(openApp, (app) =>
  app
    .click(button("Turn off"))
    .pipe(Effect.andThen(app.type(password(question), passphrase)))
);

layer(on, { buildPerTest: true })(
  "two-factor authentication that is on",
  (it) => {
    it.effect("goes off with the password", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;

        yield* app.click(inDialog(question, button("Turn off")));

        yield* app.expect(isOff).toExist();

        yield* app.expect(password(question)).toBeAbsent();
      })
    );

    it.effect("is off on the page if the answer gets lost", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "mute");

        yield* app.click(inDialog(question, button("Turn off")));

        yield* app.click(inDialog(question, button("Cancel")));

        yield* app.expect(isOff).toExist();
      })
    );

    it.effect("is off if the user leaves the page before the answer", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;
        const { navigate } = yield* Router.Router;

        yield* closeEarly(app, inDialog(question, button("Turn off")));

        yield* navigate("/assistants");

        yield* lateAnswer;

        yield* navigate("/profile");

        yield* app.expect(isOff).toExist();
      })
    );

    it.effect(
      "may still be on if the answer got lost behind a closed dialog",
      () =>
        Effect.gen(function* () {
          const app = yield* askToTurnOff;
          const turnOff = inDialog(question, button("Turn off"));

          yield* closeEarly(app, turnOff, { isLost: true });

          yield* lateAnswer;

          yield* app.expect(unsaved).toExist();
        })
    );

    it.effect("says on the next page that it may still be on", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;
        const turnOff = inDialog(question, button("Turn off"));

        yield* closeEarly(app, turnOff, { isLost: true });

        yield* leaveFor("/assistants");

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();
      })
    );

    it.effect("leaves the focus alone if the answer comes late", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;
        const newPassword = HtmlLocator.label("New password");

        yield* closeEarly(app, inDialog(question, button("Turn off")));

        yield* app.focus(newPassword);

        yield* lateAnswer;

        yield* app.expect(isOff).toExist();

        yield* app.expect(newPassword).toBeFocused();
      })
    );

    it.effect("says that it is still on if the password was wrong", () =>
      Effect.gen(function* () {
        const app = yield* askToTurnOff;

        yield* app.type(password(question), "a wrong password");

        yield* closeEarly(app, inDialog(question, button("Turn off")));

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.expect(isOn).toExist();
      })
    );

    it.effect("gives new backup codes for the password", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const renewal = "Create new backup codes?";

        yield* app.click(button("New backup codes"));

        yield* app.type(password(renewal), passphrase);

        yield* app.click(inDialog(renewal, button("New backup codes")));

        yield* app
          .expect(codes)
          .toHaveValue(Arr.join(Arr.reverse(backupCodes), "\n"));
      })
    );
  }
);
