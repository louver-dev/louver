import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { PageLoads, browserAt, openApp } from "../../setup/browser.ts";
import { lena } from "../../setup/kiosk.ts";
import { signedQuery } from "../../setup/louver/consent.ts";
import { lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { assistant, passphrase } from "../../setup/louver/session.ts";
import {
  appCode,
  backupCodes,
  lateCode,
  lockingCode,
  uselessCode,
} from "../../setup/louver/two-factor.ts";

const alert = HtmlLocator.role("alert");
const button = (name: string) => HtmlLocator.role("button", { name });
const heading = (name: string) => HtmlLocator.role("heading", { name });
const backupField = HtmlLocator.label("Backup code");
const codeField = HtmlLocator.label("Code from the app");
const email = HtmlLocator.label("Email");
const passwordField = HtmlLocator.label("Password");
const signIn = button("Sign in");

const user = Struct.assign(lena, { twoFactorEnabled: true });
const address = "/sign-in?next=%2Fprojects%2Fkiosk%2Fsegments";

const openCodeStep = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.type(email, lena.email);

  yield* app.type(passwordField, passphrase);

  yield* app.click(signIn);

  yield* app.expect(heading("Enter your code")).toExist();

  return app;
});

layer(browserAt(address, { user }), { buildPerTest: true })(
  "a sign-in with an authenticator app",
  (it) => {
    it.effect("asks for the code, and goes on to the page", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.expect(codeField).toBeFocused();

        yield* app
          .expect(codeField)
          .toHaveAttribute("autocomplete", "one-time-code");

        yield* app.click(signIn);

        yield* app.expect(alert).toHaveText("Enter the code from your app.");

        yield* app.type(codeField, "12345");

        yield* app.click(signIn);

        yield* app.expect(alert).toHaveText("The code has 6 digits.");

        yield* app.type(codeField, "654321");

        yield* app.click(signIn);

        yield* app
          .expect(alert)
          .toHaveText("Wrong code. The app shows a new one every 30 seconds.");

        yield* app.type(codeField, "123 456");

        yield* app.click(signIn);

        yield* app.expect(heading("Segments")).toExist();
      })
    );

    it.effect("takes a backup code instead", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.click(button("Use a backup code"));

        yield* app.expect(backupField).toBeFocused();

        yield* app.type(backupField, backupCodes[1]);

        yield* app.click(signIn);

        yield* app
          .expect(alert)
          .toHaveText("This code is wrong, or you used it before.");

        yield* app.type(backupField, backupCodes[0]);

        yield* app.click(signIn);

        yield* app.expect(heading("Segments")).toExist();
      })
    );

    it.effect("can go back to the app and to the password", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.click(button("Use a backup code"));

        yield* app.click(button("Use the app"));

        yield* app.expect(codeField).toBeFocused();

        yield* app.click(button("Back"));

        yield* app.expect(email).toHaveValue(lena.email);

        yield* app.expect(passwordField).toHaveValue("");
      })
    );

    it.effect("starts again if it took too long", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.type(codeField, lateCode);

        yield* app.click(signIn);

        yield* app.expect(alert).toHaveText(/^This sign-in is over/u);

        yield* app.expect(email).toHaveValue(lena.email);

        yield* app.type(passwordField, passphrase);

        yield* app.click(signIn);

        yield* app.type(codeField, appCode);

        yield* app.click(signIn);

        yield* app.expect(heading("Segments")).toExist();
      })
    );

    it.effect("starts again if the account needs no code any more", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.type(codeField, uselessCode);

        yield* app.click(signIn);

        yield* app.expect(passwordField).toExist();
      })
    );

    it.effect("stays on the step while the server checks the code", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;
        const back = button("Back");
        const mood = yield* ServerMood;

        yield* app.type(codeField, "654321");

        yield* Ref.set(mood, "late");

        yield* app.click(signIn);

        yield* app.expect(back).toHaveAttribute("aria-disabled", "true");

        yield* app
          .expect(button("Use a backup code"))
          .toHaveAttribute("aria-disabled", "true");

        yield* lateAnswer;

        yield* app.click(back);

        yield* app.expect(passwordField).toExist();
      })
    );

    it.effect("asks again whether to remember the browser", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;
        const remember = HtmlLocator.role("checkbox");

        yield* app.click(remember);

        yield* app.click(button("Use a backup code"));

        yield* app.expect(remember).toBeChecked();

        yield* app.click(button("Back"));

        yield* app.type(passwordField, passphrase);

        yield* app.click(signIn);

        yield* app.expect(remember).toBeChecked(false);
      })
    );

    it.effect("says how long no code works", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;

        yield* app.type(codeField, lockingCode);

        yield* app.click(signIn);

        yield* app
          .expect(alert)
          .toHaveText(
            "Too many wrong codes. Wait 15 minutes, then sign in again."
          );
      })
    );
  }
);

layer(browserAt(`/sign-in?${signedQuery}`, { user }), { buildPerTest: true })(
  "a sign-in with an authenticator app for an assistant",
  (it) => {
    it.effect("goes back to the assistant after the code", () =>
      Effect.gen(function* () {
        const app = yield* openCodeStep;
        const loads = yield* PageLoads;

        assert.deepStrictEqual(loads.all(), []);

        yield* app.type(codeField, appCode);

        yield* app.click(signIn);

        assert.deepStrictEqual(loads.all(), [assistant]);
      })
    );
  }
);
