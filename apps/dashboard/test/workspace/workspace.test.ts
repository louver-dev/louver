import { assert, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { PageLoads, browserAt, openApp } from "../setup/browser.ts";
import { jonas, lena } from "../setup/kiosk.ts";
import { ServerMood } from "../setup/louver/server-mood.ts";
import { passphrase } from "../setup/louver/session.ts";
import { flagPage, withNewCheckout } from "../setup/new-checkout.ts";

const { role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const flagSwitch = role("switch", { name: "The flag is on" });
const missingPage = role("heading", { name: "This page does not exist" });

const currentDraft = Locator.text("Draft").pipe(
  Locator.inside(role("navigation", { name: "Environment" })),
  Locator.and(
    Locator.not(
      Locator.text("Draft").pipe(Locator.inside(Locator.className("hidden")))
    )
  )
);

type OpenApp = Effect.Success<typeof openApp>;

const saveWithoutSession = Effect.fnUntraced(function* (app: OpenApp) {
  yield* app.click(flagSwitch);

  yield* app.click(button("Review change"));

  const mood = yield* ServerMood;

  yield* Ref.set(mood, "forgetful");

  yield* app.click(button("Save in Production"));

  yield* app.expect(button("Sign in")).toExist();
});

const signInAs = Effect.fnUntraced(function* (
  app: OpenApp,
  { email }: typeof lena
) {
  yield* app.type(HtmlLocator.label("Email"), email);

  yield* app.type(HtmlLocator.label("Password"), passphrase);

  yield* app.click(button("Sign in"));
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "a draft when the session ends",
  (it) => {
    it.effect("is still there after the sign-in, and can be saved", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* saveWithoutSession(app);

        yield* app
          .expect(
            Locator.text(
              "Your session is over. Sign in again to go on where you stopped."
            )
          )
          .toExist();

        yield* app
          .expect(HtmlLocator.label("Email"))
          .toHaveAttribute("aria-describedby", "sign-in-notice");

        yield* signInAs(app, lena);

        yield* app.expect(currentDraft).toExist();

        yield* app
          .expect(
            Locator.text(
              "Not saved, because your session was over. Your draft is still here."
            )
          )
          .toExist();

        yield* app.click(button("Review change"));

        yield* app.click(button("Save in Production"));

        yield* app.expect(Locator.text("Saved in Production")).toExist();

        assert.deepStrictEqual(loads.all(), []);
      })
    );

    it.effect("is not for somebody else who signs in", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;

        yield* saveWithoutSession(app);

        yield* signInAs(app, jonas);

        yield* Effect.sync(() => {
          assert.deepStrictEqual(loads.all(), [flagPage]);
        });

        yield* app.expect(currentDraft).toBeAbsent();
      })
    );
  }
);

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "a draft when somebody else signs in from another tab",
  (it) => {
    it.effect("is not saved in their name, and goes away", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const loads = yield* PageLoads;
        const mood = yield* ServerMood;

        yield* app.click(flagSwitch);

        yield* app.click(button("Review change"));

        yield* HttpClientRequest.post("/louver/auth/sign-in/email").pipe(
          HttpClientRequest.bodyJsonUnsafe({
            email: jonas.email,
            password: passphrase,
          }),
          HttpClient.execute
        );

        yield* Ref.set(mood, "taken");

        yield* app.click(button("Save in Production"));

        yield* Effect.sync(() => {
          assert.deepStrictEqual(loads.all(), [flagPage]);
        });

        yield* app.expect(currentDraft).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/old-bookmark", withNewCheckout), { buildPerTest: true })(
  "a draft when the person leaves the workspace",
  (it) => {
    it.effect("is still there after Back and Forward", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* router.navigate(flagPage);

        yield* app.click(flagSwitch);

        yield* router.back;

        yield* app.expect(missingPage).toExist();

        yield* router.forward;

        yield* app.expect(currentDraft).toExist();

        yield* app.expect(flagSwitch).toHaveAttribute("aria-checked", "false");
      })
    );
  }
);

layer(browserAt("/users", withNewCheckout), { buildPerTest: true })(
  "a page that opens after the end of the session",
  (it) => {
    it.effect.each(["/assistants", "/profile"])(
      "leads from %s to the sign-in and back",
      (address) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;
          const router = yield* Router.Router;

          yield* Ref.set(mood, "forgetful");

          yield* router.navigate(address);

          yield* app.expect(button("Sign in")).toExist();

          yield* signInAs(app, lena);

          assert.strictEqual(router.location().url, address);
        })
    );
  }
);

layer(browserAt("/users", withNewCheckout), { buildPerTest: true })(
  "Back from the sign-in without a connection",
  (it) => {
    it.effect("leads to the sign-in again when the connection returns", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const router = yield* Router.Router;

        yield* app.expect(role("heading", { name: "Users" })).toExist();

        yield* Ref.set(mood, "forgetful");

        yield* router.navigate("/assistants");

        yield* app.expect(button("Sign in")).toExist();

        yield* Ref.set(mood, "gone");

        yield* router.back;

        yield* app.expect(button("Try again")).toExist();

        yield* Ref.set(mood, "forgetful");

        yield* app.click(button("Try again"));

        yield* app.expect(button("Sign in")).toExist();
      })
    );
  }
);
