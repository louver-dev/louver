import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Router from "effect/ui/Router";
import * as Locator from "effect/ui/testing/Locator";

import { leaveWhileSaving, returnMuchLater } from "../../setup/away.ts";
import { alert, browserAt, openApp } from "../../setup/browser.ts";
import { bakery, jonas, kiosk, mira } from "../../setup/kiosk.ts";
import { refusedKey, takenKey } from "../../setup/louver/flags.ts";
import { closeEarly, lateAnswer } from "../../setup/louver/late-answer.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const dialog = HtmlLocator.role("dialog", { name: "New flag" });
const key = HtmlLocator.label("Key", { exact: false });
const name = HtmlLocator.label("Name");
const open = HtmlLocator.role("button", { name: "New flag" });
const submit = HtmlLocator.role("button", { name: "Create flag" });

const own = HtmlLocator.role("radio", { name: "Own variants" });
const firstName = HtmlLocator.label("Name of variant 1");
const firstValue = HtmlLocator.label("Value of variant 1");
const secondName = HtmlLocator.label("Name of variant 2");
const secondValue = HtmlLocator.label("Value of variant 2");

const notJson = "This is not JSON. Put a text in quotes.";

const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

const url = "/projects/kiosk/flags";

const signedIn = browserAt(url, {
  isSignedIn: true,
  projects: [kiosk, bakery],
});

layer(signedIn, { buildPerTest: true })("CreateFlag", (it) => {
  it.effect("creates the first flag, and says what is wrong before", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(Locator.text("No flag yet")).toExist();

      yield* app.click(open);

      yield* app.click(submit);

      yield* app.expect(alert).toHaveCount(2);

      yield* app.type(name, "New checkout");

      yield* app.expect(key).toHaveValue(takenKey);

      yield* app.click(submit);

      yield* app.expect(alert).toHaveText("Another flag already has this key.");

      yield* app.type(key, "checkout-2027");

      yield* app.click(submit);

      yield* app.expect(dialog).toBeAbsent();

      yield* app
        .expect(HtmlLocator.role("heading", { name: "New checkout" }))
        .toExist();

      yield* app.expect(Locator.text("checkout-2027")).toExist();
    })
  );

  it.effect("starts over after a person left the page during a save", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(name, "Night checkout");

      yield* leaveWhileSaving(app, ["Create flag", "Cancel"]);

      yield* app.click(open);

      yield* app.expect(submit).toHaveAttribute("aria-disabled", false);

      yield* app.expect(name).toHaveValue("");
    })
  );

  it.effect("keeps what the person typed when the flags do not load", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const router = yield* Router.Router;
      const server = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, "Night checkout");

      yield* returnMuchLater(app, "gone");

      yield* router.forward;

      yield* app
        .expect(HtmlLocator.role("button", { name: "Project Bakery" }))
        .toExist();

      yield* router.back;

      yield* app
        .expect(HtmlLocator.role("button", { name: "Try again" }))
        .toExist();

      yield* Ref.set(server, "well");

      yield* app.click(HtmlLocator.role("button", { name: "Try again" }));

      yield* TestClock.adjust("1 second");

      yield* app.expect(name).toHaveValue("Night checkout");
    })
  );

  it.effect("creates a flag with own variants", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(name, "Color of the button");

      yield* app.click(own);

      yield* app.type(firstName, "blue");

      yield* app.type(firstValue, "blue");

      yield* app.type(secondName, "blue");

      yield* app.click(submit);

      yield* app.expect(alert).toHaveCount(3);

      yield* app.expect(Locator.text(notJson)).toExist();

      yield* app
        .expect(Locator.text("Another variant already has this name."))
        .toExist();

      yield* app.expect(Locator.text("Enter a value.")).toExist();

      yield* app.type(firstValue, '"#0044cc"');

      yield* app.type(secondName, "red");

      yield* app.type(secondValue, '"#cc2200"');

      yield* app.expect(alert).toBeAbsent();

      yield* app.click(submit);

      yield* app.expect(dialog).toBeAbsent();
    })
  );

  it.effect("starts again after the person left while the server creates", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, " Gift cards ");

      yield* Ref.set(mood, "late");

      yield* app.click(submit);

      yield* app.click(HtmlLocator.role("button", { name: "Cancel" }));

      yield* TestClock.adjust("21 seconds");

      yield* app.expect(Locator.text("Gift cards")).toExist();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");
    })
  );

  it.effect("takes no more changes while the server creates the flag", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, "Gift cards");

      yield* Ref.set(mood, "late");

      yield* app.click(submit);

      yield* app.type(name, "Typed too late");

      yield* app.expect(name).toHaveValue("Gift cards");

      yield* app.submit(name);

      yield* TestClock.adjust("21 seconds");

      yield* app
        .expect(HtmlLocator.role("heading", { name: "Gift cards" }))
        .toExist();
    })
  );

  it.effect("can be sent again after the server did not answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, "Gift cards");

      yield* Ref.set(mood, "silent");

      yield* app.click(submit);

      yield* TestClock.adjust("31 seconds");

      yield* app
        .expect(alert)
        .toHaveText(/^Louver did not answer\. It may have worked anyway/u);

      yield* Ref.set(mood, "well");

      yield* app.type(name, "Gift vouchers");

      yield* app.click(submit);

      yield* app.expect(dialog).toBeAbsent();
    })
  );

  it.effect.each([
    { isLost: true, text: "Gift cards", why: "gets lost" },
    { isLost: false, text: takenKey, why: "has a key that is taken" },
  ])("says after the form closed that a flag $why", ({ isLost, text }) =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(name, text);

      yield* closeEarly(app, submit, { isLost });

      yield* lateAnswer;

      yield* app.expect(unsaved).toExist();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");

      yield* app.expect(submit).toHaveAttribute("aria-disabled", false);
    })
  );

  it.effect("starts again after the person cancelled a failed one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, "Gift cards");

      yield* Ref.set(mood, "gone");

      yield* app.click(submit);

      yield* app.expect(alert).toExist();

      yield* app.click(HtmlLocator.role("button", { name: "Cancel" }));

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");
    })
  );

  it.effect("shows at each field what the server refused", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(name, refusedKey);

      yield* app.click(own);

      yield* app.type(firstName, "a");

      yield* app.type(firstValue, "1");

      yield* app.type(secondName, "b");

      yield* app.type(secondValue, "2");

      yield* app.click(submit);

      yield* app.expect(alert).toHaveCount(3);

      yield* app.expect(name).toHaveAttribute("aria-invalid", "true");

      yield* app.expect(firstValue).toHaveAttribute("aria-invalid", false);

      yield* app.expect(secondValue).toHaveAttribute("aria-invalid", "true");
    })
  );
});

layer(browserAt(flagPage, withNewCheckout))(
  "CreateFlag after a visit to a flag",
  (it) => {
    it.effect("opens the new flag", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const router = yield* Router.Router;

        yield* app.expect(role("heading", { name: "New checkout" })).toExist();

        yield* router.navigate(url);

        yield* app.click(open);

        yield* app.type(name, "Gift cards");

        yield* app.click(submit);

        yield* app.expect(role("heading", { name: "Gift cards" })).toExist();
      })
    );
  }
);

describe("the role of a person", () => {
  layer(browserAt(url, { isSignedIn: true, user: jonas }))((it) => {
    it.effect("lets an editor create a flag", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(open).toExist();
      })
    );
  });

  layer(browserAt(url, { isSignedIn: true, user: mira }))((it) => {
    it.effect("offers no new flag to a viewer", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(Locator.text("No flag yet")).toExist();

        yield* app.expect(HtmlLocator.role("table")).toBeAbsent();

        yield* app.expect(open).toBeAbsent();
      })
    );
  });
});
