import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";
import * as TestHost from "effect/ui/testing/TestHost";

import {
  browserAt,
  openApp,
  openAssistants,
  openUsers,
} from "../setup/browser.ts";
import { closeEarly, lateAnswer } from "../setup/louver/late-answer.ts";
import { ServerMood } from "../setup/louver/server-mood.ts";

const { label, role } = HtmlLocator;

const button = (name: string) => role("button", { name });
const inDialog = Locator.inside(role("dialog"));
const name = label("Name", { exact: false });

const sdkKeys = "/projects/kiosk/settings?view=sdk-keys";

const leaveFor = (address: string) =>
  Effect.flatMap(Router.Router, (router) => router.navigate(address)).pipe(
    Effect.andThen(TestHost.settle)
  );

const leaveBeforeTheKey = Effect.gen(function* () {
  const app = yield* openApp;

  yield* app.click(button("New SDK key"));

  yield* app.type(name, "Checkout");

  yield* closeEarly(app, button("Create key"));

  yield* leaveFor("/profile");

  return app;
});

layer(browserAt(sdkKeys, { isSignedIn: true }), { buildPerTest: true })(
  "a secret that nobody saw",
  (it) => {
    it.effect("of an SDK key takes the key with it", () =>
      Effect.gen(function* () {
        const app = yield* leaveBeforeTheKey;

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Checkout”.+ Louver deleted it again/u))
          .toExist();

        yield* leaveFor(sdkKeys);

        yield* app.expect(role("row", { name: /Checkout/u })).toBeAbsent();

        yield* app.click(button("Close the message"));

        yield* app.expect(Locator.text(/^You left before/u)).toBeAbsent();
      })
    );

    it.effect("of an SDK key stays with it if the server is gone", () =>
      Effect.gen(function* () {
        const app = yield* leaveBeforeTheKey;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "gone");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Checkout”.+ Delete it yourself/u))
          .toExist();
      })
    );
  }
);

layer(browserAt("/assistants", { isSignedIn: true }))(
  "the secret of a token that nobody saw",
  (it) => {
    it.effect("takes the token with it", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app.click(button("Create token"));

        yield* app.type(name, "Nightly report");

        yield* closeEarly(app, button("Create token").pipe(inDialog));

        yield* leaveFor("/profile");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/“Nightly report”.+ deleted it again/u))
          .toExist();

        yield* leaveFor("/assistants");

        yield* app.expect(button("Delete: Nightly report")).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/users", { isSignedIn: true }))(
  "a link for a password that nobody saw",
  (it) => {
    it.effect("needs another one", () =>
      Effect.gen(function* () {
        const app = yield* openUsers;

        yield* app.click(button("Invite user"));

        yield* app.type(name, "Nora Lind");

        yield* app.type(label("Email", { exact: false }), "nora@kiosk.example");

        yield* closeEarly(app, button("Create link"));

        yield* leaveFor("/profile");

        yield* lateAnswer;

        yield* app
          .expect(Locator.text(/^You left before .+ Create another link/u))
          .toExist();
      })
    );
  }
);
