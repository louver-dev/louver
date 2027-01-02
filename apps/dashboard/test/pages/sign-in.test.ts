import { assert, layer } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "#dashboard/routes.ts";
import {
  PageLoads,
  browserAt,
  goToSignIn,
  openApp,
} from "#test/setup/browser.ts";
import { kiosk, lena } from "#test/setup/kiosk.ts";
import { setupCode } from "#test/setup/louver.ts";
import { callback, signedQuery } from "#test/setup/louver/consent.ts";
import { ServerMood, brokenRequestId } from "#test/setup/louver/server-mood.ts";
import { assistant, passphrase } from "#test/setup/louver/session/session.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { signInAs } from "#test/setup/pages/sign-in.ts";

const alert = HtmlLocator.role("alert");
const code = HtmlLocator.label("Code from the server log");
const email = HtmlLocator.label("Email");
const newPassword = HtmlLocator.label("New password", { exact: false });
const passwordField = HtmlLocator.label("Password");
const signIn = button("Sign in");

const next = AppRoute.Segments.href({ params: { projectKey: kiosk.key } });

const visit = browserAt(AppRoute.SignIn.href({ search: { next } }));

layer(visit, { buildPerTest: true })("the sign-in", (it) => {
  it.effect("goes on to the page that the user asked for", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* signInAs(app, lena);

      yield* app.expect(heading("Segments")).toExist();

      yield* app.expect(signIn).toBeAbsent();
    })
  );

  it.effect("is free again after a person left it during a sign-in", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* Ref.set(mood, "late");

      yield* signInAs(app, lena);

      yield* router.push(AppRoute.SetPassword());

      yield* app.expect(signIn).toBeAbsent();

      yield* router.back;

      yield* app.expect(signIn).toHaveAttribute("aria-disabled", false);

      yield* app.expect(email).toHaveValue(lena.email);

      yield* app.expect(alert).toBeAbsent();
    })
  );

  it.effect("asks for what is missing", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(signIn);

      yield* app.expect(alert).toHaveCount(2);

      yield* app.type(email, "lena");

      yield* app.type(passwordField, passphrase);

      yield* app.click(signIn);

      yield* app
        .expect(alert)
        .toHaveText("This email is not complete. Example: name@example.com");
    })
  );

  it.effect("counts down after too many wrong passwords", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(email, lena.email);

      yield* app.type(passwordField, "a wrong password");

      yield* app.click(signIn);

      yield* app
        .expect(alert)
        .toHaveText("The email or the password is wrong.");

      yield* app.click(signIn);

      yield* app.click(signIn);

      yield* app
        .expect(alert)
        .toHaveText("Too many attempts. Wait a moment, then try again.");

      yield* app.expect(button("2 seconds left")).toExist();

      yield* TestClock.adjust(Duration.seconds(1));

      yield* app.expect(button("1 second left")).toExist();

      yield* TestClock.adjust(Duration.seconds(1));

      yield* app
        .expect(HtmlLocator.role("status"))
        .toHaveText("You can try again now.");

      yield* app.expect(alert).toBeAbsent();

      yield* app.expect(email).toHaveValue(lena.email);

      yield* app.type(passwordField, passphrase);

      yield* app.click(signIn);

      yield* app.expect(heading("Segments")).toExist();
    })
  );

  it.effect("can be sent again after the server did not answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "silent");

      yield* signInAs(app, lena);

      yield* TestClock.adjust("31 seconds");

      yield* app
        .expect(alert)
        .toHaveText("Louver does not answer. Try again in a moment.");

      yield* Ref.set(mood, "well");

      yield* app.click(signIn);

      yield* app.expect(heading("Segments")).toExist();
    })
  );
});

layer(browserAt(`/sign-in?${signedQuery}`), { buildPerTest: true })(
  "the sign-in for an assistant",
  (it) => {
    it.effect("goes back to the assistant", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* signInAs(app, lena);

        assert.deepStrictEqual(loads.all(), [assistant]);

        yield* app.expect(heading("Access allowed")).toBeAbsent();
      })
    );
  }
);

const consent = `/consent?${signedQuery}`;

layer(browserAt(AppRoute.SignIn.href({ search: { next: consent } })))(
  "the sign-in before a consent",
  (it) => {
    it.effect("opens the whole signed request without a page load", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* signInAs(app, lena);

        yield* app.expect(heading("Allow access?")).toExist();

        yield* app.expect(signIn).toBeAbsent();

        assert.strictEqual(loads.current().url, consent);

        yield* TestClock.adjust("500 millis");

        yield* app.click(button("Allow"));

        assert.deepStrictEqual(loads.all(), [
          callback.allowed({ projects: "all", readOnly: true }),
        ]);
      })
    );
  }
);

layer(browserAt(`/sign-in?${signedQuery}`, { assistant: consent }))(
  "the sign-in for an assistant that needs a consent",
  (it) => {
    it.effect("leads to the consent again if it did not open", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const again = HtmlLocator.role("link", { name: "Try again" });

        yield* signInAs(app, lena);

        yield* app.expect(again).toBeAbsent();

        yield* TestClock.adjust("10 seconds");

        yield* app.expect(again).toHaveAttribute("href", consent);

        yield* app.expect(passwordField).toBeAbsent();
      })
    );
  }
);

const createAccount = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openApp>,
  codeFromLog: string
) {
  yield* app.type(code, codeFromLog);

  yield* app.type(HtmlLocator.label("Name"), lena.name);

  yield* app.type(email, lena.email);

  yield* app.type(newPassword, passphrase);

  yield* app.click(button("Create account"));
});

const installation = browserAt("/sign-in", { isSetUp: false });

layer(installation, { buildPerTest: true })("a new installation", (it) => {
  it.effect("says to the browser what belongs in each field", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      for (const [field, autocomplete] of [
        [code, "one-time-code"],
        [HtmlLocator.label("Name"), "name"],
        [email, "username"],
        [newPassword, "new-password"],
      ] as const) {
        yield* app.expect(field).toHaveAttribute("autocomplete", autocomplete);

        yield* app.expect(field).toHaveAttribute("required", "");
      }

      yield* app.expect(email).toHaveAttribute("type", "email");
    })
  );

  it.effect("creates the first user with the code from the log", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* createAccount(app, "another code");

      yield* app
        .expect(alert)
        .toHaveText("Wrong code. The log shows the right one again.");

      yield* app.expect(code).toHaveAttribute("aria-invalid", "true");

      yield* app.type(code, setupCode);

      yield* app.click(button("Create account"));

      yield* app.expect(heading("Flags")).toExist();
    })
  );

  it.effect("shows the ID of each error that stops the first user", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const copy = button(`Copy: ${brokenRequestId}`);

      yield* Ref.set(mood, "broken");

      yield* createAccount(app, setupCode);

      yield* app.click(button("Close the message"));

      yield* app.expect(copy).toBeAbsent();

      yield* app.click(button("Create account"));

      yield* app.expect(copy).toExist();
    })
  );

  it.effect("asks its first user to sign in when their session is over", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* createAccount(app, setupCode);

      yield* app.expect(heading("Flags")).toExist();

      yield* app.expect(signIn).toBeAbsent();

      yield* goToSignIn;

      yield* app.expect(heading("Sign in")).toExist();

      yield* app.expect(heading("Set up Louver")).toBeAbsent();
    })
  );
});
