import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, eventually, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { withNewCheckout } from "../../setup/new-checkout.ts";
import { renameBeta } from "../../setup/segment-config.ts";

const { label, role } = HtmlLocator;

const button = (text: string) => role("button", { name: text });
const heading = (text: string) => role("heading", { name: text });
const dialog = role("dialog", { name: "Edit details" });
const description = label("Description", { exact: false });
const error = role("alert").pipe(Locator.inside(dialog));
const name = label("Name");
const news = role("status").pipe(Locator.inside(dialog));

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("the details of a segment that two people change", (it) => {
  it.effect("keep what each of them changed", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Edit details"));

      yield* app.type(description, "They try it first.");

      yield* renameBeta("Night owls");

      yield* eventually(app.expect(name).toHaveValue("Night owls"));

      yield* app
        .expect(news)
        .toHaveText(
          "Somebody else changed the details. Whatever you did not touch is up to date here."
        );

      yield* app.click(button("Save details"));

      yield* eventually(app.expect(dialog).toBeAbsent());

      yield* eventually(app.expect(heading("Night owls")).toExist());

      yield* app.expect(Locator.text("They try it first.")).toExist();
    })
  );

  it.effect("say what the next save replaces", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Edit details"));

      yield* app.type(name, "Early birds");

      yield* renameBeta("Night owls");

      yield* eventually(
        app
          .expect(news)
          .toHaveText(/your version applies:Name, now Night owls/u)
      );

      yield* app.click(button("Save details"));

      yield* eventually(app.expect(heading("Early birds")).toExist());
    })
  );

  it.effect("are not replaced before the person knows the other ones", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "deaf");

      yield* TestClock.adjust("1 minute");

      yield* app.click(button("Edit details"));

      yield* app.type(description, "They try it first.");

      yield* renameBeta("Night owls");

      yield* app.click(button("Save details"));

      yield* app.expect(error).toHaveText(/^Somebody else has just saved/u);

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* eventually(app.expect(name).toHaveValue("Night owls"));

      yield* app.expect(description).toHaveValue("They try it first.");
    })
  );

  it.effect("are saved although the answer gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(button("Edit details"));

      yield* app.type(name, "Early birds ");

      yield* Ref.set(yield* ServerMood, "mute");

      yield* app.click(button("Save details"));

      yield* eventually(app.expect(dialog).toBeAbsent());

      yield* eventually(app.expect(heading("Early birds")).toExist());
    })
  );
});
