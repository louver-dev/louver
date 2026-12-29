import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { visitProfile } from "../../setup/away.ts";
import { browserAt, openApp } from "../../setup/browser.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { secretEnd } from "../../setup/louver/settings.ts";

const { label, role } = HtmlLocator;

const url = "/projects/kiosk/settings?view=sdk-keys";
const button = (name: string) => role("button", { name });
const row = role("row", { name: /Checkout/u });
const secret = label("SDK key");

layer(browserAt(`${url}&env=staging`, { isSignedIn: true }))(
  "the SDK keys of an environment",
  (it) => {
    it.effect("show a new key once, and go away after a question", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(Locator.text(/needs a key to read the flags of Staging\./u))
          .toExist();

        yield* app.click(button("New SDK key"));

        yield* app.type(label("Name", { exact: false }), "Checkout");

        yield* app.change(role("radio", { name: /^Client/u }), "client");

        yield* app.click(button("Create key"));

        yield* app.expect(secret).toHaveValue(`louver_client_${secretEnd}`);

        yield* app.expect(Locator.text(/^createClient\(/u)).toExist();

        yield* app.click(button("Done"));

        yield* app.expect(role("heading", { name: "SDK keys" })).toBeFocused();

        yield* app.expect(row).toHaveText(/ends in Zm4Q.*Client/u);

        yield* app.click(button("New SDK key"));

        yield* app.expect(secret).toBeAbsent();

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

      yield* app.click(button("New SDK key"));

      yield* app.type(label("Name", { exact: false }), "Checkout");

      yield* Ref.set(mood, "late");

      yield* app.click(button("Create key"));

      yield* app.change(role("radio", { name: /^Client/u }), "client");

      yield* TestClock.adjust("11 seconds");

      yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);

      yield* app.expect(Locator.text(/^Flags\.layerRemote\(/u)).toExist();
    })
  );
});

layer(browserAt(url, { isSignedIn: true }))(
  "an SDK key that a person left with Back before they pressed “Done”",
  (it) => {
    it.effect("does not open the form again when they return", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(button("New SDK key"));

        yield* app.type(label("Name", { exact: false }), "Checkout");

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
  const name = label("Name", { exact: false });

  yield* app.click(button("New SDK key"));

  yield* app.type(name, "Checkout");

  yield* closeEarly(app, button("Create key"));

  yield* app.click(button("New SDK key"));

  yield* app.type(name, "Till");

  yield* lateAnswer;

  return { ...app, name };
});

layer(browserAt(url, { isSignedIn: true }))(
  "an SDK key that comes while the form for the next one is open",
  (it) => {
    it.effect("shows its secret, and the form keeps what stands in it", () =>
      Effect.gen(function* () {
        const app = yield* tillAfterCheckout;

        yield* app.expect(secret).toHaveValue(`louver_server_${secretEnd}`);

        yield* app.click(button("Done"));

        yield* app.click(button("New SDK key"));

        yield* app.expect(app.name).toHaveValue("Till");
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
        const name = label("Name", { exact: false });

        yield* app.click(button("New SDK key"));

        yield* app.type(name, "Checkout");

        yield* app.click(button("Create key"));

        yield* app.expect(role("alert")).toHaveText(/^Only admins/u);

        yield* app.click(button("Cancel"));

        yield* app.click(button("New SDK key"));

        yield* app.expect(name).toHaveValue("");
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

        yield* app.expect(app.name).toHaveValue("Till");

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
