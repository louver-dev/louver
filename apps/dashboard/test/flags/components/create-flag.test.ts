import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { takenKey } from "../../setup/flags.ts";

const alert = HtmlLocator.role("alert");
const dialog = HtmlLocator.role("dialog", { name: "New flag" });
const key = HtmlLocator.label("Key", { exact: false });
const name = HtmlLocator.label("Name");
const open = HtmlLocator.role("button", { name: "New flag" });
const submit = HtmlLocator.role("button", { name: "Create flag" });

const signedIn = browserAt("/projects/kiosk/flags", { isSignedIn: true });

layer(signedIn, { buildPerTest: true })("CreateFlag", (it) => {
  it.effect("creates a flag, and says what is wrong before", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.click(submit);

      yield* app.expect(alert).toHaveCount(2);

      yield* app.type(name, "New checkout");

      yield* app.expect(key).toHaveValue(takenKey);

      yield* app.click(submit);

      yield* app.expect(alert).toHaveText("Another flag has this key.");

      yield* app.type(key, "checkout-2027");

      yield* app.click(submit);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(open);

      yield* app.expect(name).toHaveValue("");
    })
  );
});
