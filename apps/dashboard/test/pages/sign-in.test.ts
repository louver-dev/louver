import { assert, layer } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";

import { AppRoute } from "../../src/routes.ts";
import { PageLoads, browserAt, goToSignIn, openApp } from "../setup/browser.ts";
import { kiosk, lena } from "../setup/kiosk.ts";
import { setupCode } from "../setup/louver.ts";
import { callback, signedQuery } from "../setup/louver/consent.ts";
import { ServerMood } from "../setup/louver/server-mood.ts";
import { assistant, passphrase } from "../setup/louver/session.ts";

const alert = HtmlLocator.role("alert");
const button = (name: string) => HtmlLocator.role("button", { name });
const heading = (name: string) => HtmlLocator.role("heading", { name });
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

      yield* app.type(email, lena.email);

      yield* app.type(passwordField, passphrase);

      yield* app.click(signIn);

      yield* app.expect(heading("Segments")).toExist();

      yield* app.expect(signIn).toBeAbsent();
    })
  );

  it.effect("is free again after a person left it during a sign-in", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;
      const router = yield* Router.Router;

      yield* app.type(email, lena.email);

      yield* app.type(passwordField, passphrase);

      yield* Ref.set(mood, "late");

      yield* app.click(signIn);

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

      yield* app.type(email, lena.email);

      yield* app.type(passwordField, passphrase);

      yield* Ref.set(mood, "silent");

      yield* app.click(signIn);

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

        yield* app.type(email, lena.email);

        yield* app.type(passwordField, passphrase);

        yield* app.click(signIn);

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

        yield* app.type(email, lena.email);

        yield* app.type(passwordField, passphrase);

        yield* app.click(signIn);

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
    it.effect("opens the consent again if it did not open", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* app.type(email, lena.email);

        yield* app.type(passwordField, passphrase);

        yield* app.click(signIn);

        yield* app.expect(alert).toBeAbsent();

        yield* TestClock.adjust("10 seconds");

        yield* app
          .expect(alert)
          .toHaveText("Louver does not answer. Try again in a moment.");

        yield* Ref.set(mood, "silent");

        yield* app.click(signIn);

        assert.deepStrictEqual(loads.all(), [consent, consent]);

        yield* TestClock.adjust("10 seconds");

        yield* Ref.set(mood, "well");

        yield* app.type(email, "somebody@example.com");

        yield* app.click(signIn);

        yield* app
          .expect(alert)
          .toHaveText("The email or the password is wrong.");
      })
    );
  }
);

const appAddress = "cursor://anysphere.cursor-mcp/oauth/callback?code=a";

layer(browserAt(`/sign-in?${signedQuery}`, { assistant: appAddress }), {
  buildPerTest: true,
})("the sign-in for an assistant that is an app", (it) => {
  it.effect("opens the app, and says where to go on", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const loads = yield* PageLoads;

      yield* app.type(email, lena.email);

      yield* app.type(passwordField, passphrase);

      yield* app.click(signIn);

      assert.deepStrictEqual(loads.all(), [appAddress]);

      yield* app.expect(heading("Access allowed")).toExist();

      yield* app.expect(signIn).toBeAbsent();
    })
  );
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

      yield* app.type(code, "another code");

      yield* app.type(HtmlLocator.label("Name"), lena.name);

      yield* app.type(email, lena.email);

      yield* app.type(newPassword, passphrase);

      yield* app.click(button("Create account"));

      yield* app
        .expect(alert)
        .toHaveText("Wrong code. The log shows the right one again.");

      yield* app.expect(code).toHaveAttribute("aria-invalid", "true");

      yield* app.type(code, setupCode);

      yield* app.click(button("Create account"));

      yield* app.expect(heading("Flags")).toExist();
    })
  );

  it.effect("asks its first user to sign in when their session is over", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.type(code, setupCode);

      yield* app.type(HtmlLocator.label("Name"), lena.name);

      yield* app.type(email, lena.email);

      yield* app.type(newPassword, passphrase);

      yield* app.click(button("Create account"));

      yield* app.expect(heading("Flags")).toExist();

      yield* app.expect(signIn).toBeAbsent();

      yield* goToSignIn;

      yield* app.expect(heading("Sign in")).toExist();

      yield* app.expect(heading("Set up Louver")).toBeAbsent();
    })
  );
});
