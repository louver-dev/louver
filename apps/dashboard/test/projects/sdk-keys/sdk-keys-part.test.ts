import { layer } from "@effect/vitest";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { returnLater, visitProfile } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { secretEnd } from "#test/setup/louver/settings.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { keyName, nameNewKey } from "#test/setup/pages/sdk-keys.ts";

const { label, role } = HtmlLocator;

type App = Effect.Success<typeof openApp>;

const url = "/projects/kiosk/settings?view=sdk-keys";
const row = role("row", { name: /Checkout/u });
const secret = label("SDK key");
const isThere = Locator.text("“Checkout” is created. It ends in Zm4Q.");

layer(browserAt(`${url}&env=staging`, { isSignedIn: true }))(
  "the SDK keys of an environment",
  (it) => {
    it.effect("show a new key once, and go away after a question", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text(/needs a key to read the flags of Staging\./u))
          .toExist();

        yield* nameNewKey(app, "Checkout");

        yield* app.change(role("radio", { name: /^Client/u }), "client");

        yield* app.click(button("Create key"));

        yield* app.expect(secret).toHaveValue(`louver_client_${secretEnd}`);

        yield* app.expect(Locator.text(/^createClient\(/u)).toExist();

        yield* app.click(button("Done"));

        yield* app
          .expect(role("heading", { name: "SDK keys 1" }))
          .toBeFocused();

        yield* app.expect(row).toHaveText(/ends in Zm4Q.*Client/u);

        yield* app.expect(isThere).toBeAbsent();

        yield* app.click(button("New SDK key"));

        yield* app.expect(secret).toBeAbsent();

        yield* app.expect(keyName).toHaveValue("");

        yield* app.click(button("Cancel"));

        yield* app.click(button("Delete: Checkout"));

        yield* app.click(button("Delete"));

        yield* app.expect(row).toBeAbsent();

        yield* app.expect(role("heading", { name: "SDK keys" })).toBeFocused();
      })
    );
  }
);

layer(browserAt(url, { isSignedIn: true }))("a new SDK key", (it) => {
  it.effect("comes with the code for its kind, whatever is picked later", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* nameNewKey(app, "Checkout");

      yield* Ref.set(mood, "late");

      yield* app.click(button("Create key"));

      yield* app.change(role("radio", { name: /^Client/u }), "client");

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);

      yield* app.expect(Locator.text(/^createLouver\(/u)).toExist();
    })
  );
});

layer(browserAt(url, { isSignedIn: true }))(
  "an SDK key that a person left with Back before they pressed “Done”",
  (it) => {
    it.effect("does not open the form again when they return", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* nameNewKey(app, "Checkout");

        yield* app.click(button("Create key"));

        yield* app.expect(secret).toExist();

        yield* visitProfile(app);

        yield* app.expect(row).toExist();

        yield* app.expect(role("dialog")).toBeAbsent();

        yield* app.click(button("Delete: Checkout"));

        yield* app.click(button("Cancel"));

        yield* app.expect(role("dialog")).toBeAbsent();
      })
    );
  }
);

const tillAfterCheckout = Effect.gen(function* () {
  const app = yield* openApp;

  yield* nameNewKey(app, "Checkout");

  yield* closeEarly(app, button("Create key"));

  yield* nameNewKey(app, "Till");

  yield* lateAnswer;

  return app;
});

layer(browserAt(url, { isSignedIn: true }), { buildPerTest: true })(
  "an SDK key that comes while the form for the next one is open",
  (it) => {
    it.effect("shows its secret, and the form keeps what stands in it", () =>
      Effect.gen(function* () {
        const app = yield* tillAfterCheckout;

        yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);

        yield* app.click(button("Done"));

        yield* app.click(button("New SDK key"));

        yield* app.expect(keyName).toHaveValue("Till");
      })
    );

    it.effect("shows its secret, and the form keeps another kind", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const mood = yield* ServerMood;
        const forClient = role("radio", { name: /^Client/u });

        yield* nameNewKey(app, "Checkout");

        yield* Ref.set(mood, "late");

        yield* app.click(button("Create key"));

        yield* app.change(forClient, "client");

        yield* lateAnswer;

        yield* app.click(button("Done"));

        yield* app.click(button("New SDK key"));

        yield* app.expect(keyName).toHaveValue("Checkout");

        yield* app.expect(forClient).toBeChecked();
      })
    );
  }
);

layer(browserAt(url, { isRefusing: true, isSignedIn: true }))(
  "an SDK key that the server refused",
  (it) => {
    it.effect("is not in the form any more after it closed", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* nameNewKey(app, "Checkout");

        yield* app.click(button("Create key"));

        yield* app.expect(role("alert")).toHaveText(/^Only admins/u);

        yield* app.click(button("Cancel"));

        yield* app.click(button("New SDK key"));

        yield* app.expect(keyName).toHaveValue("");
      })
    );
  }
);

layer(browserAt(url, { isRefusing: true, isSignedIn: true }))(
  "an SDK key that the server refused after its form closed",
  (it) => {
    it.effect("leaves the form for the next one as it is", () =>
      Effect.gen(function* () {
        const app = yield* tillAfterCheckout;

        yield* app
          .expect(Locator.text(/^“Checkout” was not created\. Only admins/u))
          .toExist();

        yield* app.expect(keyName).toHaveValue("Till");

        yield* app.expect(role("alert")).toHaveText("");
      })
    );
  }
);

layer(browserAt(url, { environmentsAre: "missing", isSignedIn: true }))(
  "the SDK keys of a project without an environment",
  (it) => {
    it.effect("lead to the environments", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: "Go to the environments" }))
          .toHaveAttribute("href", "/projects/kiosk/settings");
      })
    );
  }
);

layer(browserAt(`${url}&env=preview`, { isSignedIn: true }))(
  "the SDK keys of an environment that does not exist",
  (it) => {
    it.effect("lead to the keys of the first one", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(role("link", { name: /Production/u }))
          .toHaveAttribute("href", /view=sdk-keys/u);
      })
    );
  }
);

const fifty = Arr.makeBy(50, (index) => ({
  lastCharacters: "x7Qa",
  name: NameSchema.make(`App ${index + 1}`),
}));

const missCheckout = Effect.fnUntraced(function* (app: App) {
  yield* nameNewKey(app, "Checkout");

  yield* app.click(button("Create key"));

  yield* app.click(button("Done"));

  yield* app.expect(row).toBeAbsent();

  yield* app.expect(isThere).toExist();
});

layer(browserAt(url, { isSignedIn: true, sdkKeys: fifty }), {
  buildPerTest: true,
})("a new SDK key that is not among the first ones", (it) => {
  it.effect("is named until more keys show it", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* missCheckout(app);

      yield* Ref.set(mood, "late");

      yield* app.click(button("Show more keys"));

      yield* app.expect(isThere).toExist();

      yield* lateAnswer;

      yield* app.expect(row).toExist();

      yield* app.expect(isThere).toBeAbsent();
    })
  );

  it.effect("stays named while the list loads again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* missCheckout(app);

      yield* Ref.set(mood, "late");

      yield* returnLater;

      yield* app.expect(isThere).toExist();
    })
  );

  it.effect("is not named before the list loads again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* nameNewKey(app, "Checkout");

      yield* Ref.set(mood, "late");

      yield* app.click(button("Create key"));

      yield* Ref.set(mood, "gone");

      yield* lateAnswer;

      yield* app.expect(secret).toExist();

      yield* app.expect(isThere).toBeAbsent();

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(isThere).toExist();
    })
  );

  it.effect("is not named any more after another search", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* missCheckout(app);

      yield* app.type(role("searchbox"), "App");

      yield* app.expect(isThere).toBeAbsent();

      yield* app.type(role("searchbox"), "");

      yield* app.expect(row).toBeAbsent();

      yield* app.expect(isThere).toBeAbsent();
    })
  );

  it.effect.each(["New SDK key", "Delete: App 1"])(
    "is not named any more after a press on “%s”",
    (press) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* missCheckout(app);

        yield* app.click(button(press));

        yield* app.expect(isThere).toBeAbsent();
      })
  );

  it.effect("leaves the message about a deletion that got lost", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Delete: App 1"));

      yield* closeEarly(app, button("Delete"), { isLost: true });

      yield* nameNewKey(app, "Checkout");

      yield* lateAnswer;

      yield* app.click(button("Create key"));

      yield* app.click(button("Done"));

      yield* app
        .expect(
          Locator.text(
            "Louver did not answer. Your change for “App 1” may still have arrived. “Checkout” is created. It ends in Zm4Q."
          )
        )
        .toExist();
    })
  );
});
