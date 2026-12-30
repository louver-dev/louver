import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { withNewCheckout } from "../../setup/new-checkout.ts";
import { detailsForm } from "../../setup/pages/details-form.ts";
import { renameBeta } from "../../setup/segment-config.ts";

const { role } = HtmlLocator;

const heading = (text: string) => role("heading", { name: text });

const { description, dialog, error, name, news, open, save } = detailsForm;

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("the details of a segment that two people change", (it) => {
  it.effect("keep what each of them changed", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(description, "They try it first.");

      yield* renameBeta("Night owls");

      yield* app.expect(name).toHaveValue("Night owls");

      yield* app
        .expect(news)
        .toHaveText(
          "Somebody else changed the details. Whatever you did not touch is up to date here."
        );

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(heading("Night owls")).toExist();

      yield* app.expect(Locator.text("They try it first.")).toExist();
    })
  );

  it.effect("say what the next save replaces", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(open);

      yield* app.type(name, "Early birds");

      yield* renameBeta("Night owls");

      yield* app
        .expect(news)
        .toHaveText(/your version applies:Name, now Night owls/u);

      yield* app.click(save);

      yield* app.expect(heading("Early birds")).toExist();
    })
  );

  it.effect("are not replaced before the person knows the other ones", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "deaf");

      yield* TestClock.adjust("1 minute");

      yield* app.click(open);

      yield* app.type(description, "They try it first.");

      yield* renameBeta("Night owls");

      yield* app.click(save);

      yield* app.expect(error).toHaveText(/^Somebody else has just saved/u);

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(name).toHaveValue("Night owls");

      yield* app.expect(description).toHaveValue("They try it first.");
    })
  );

  it.effect("are saved although the answer gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(open);

      yield* app.type(name, "Early birds ");

      yield* Ref.set(mood, "mute");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(heading("Early birds")).toExist();
    })
  );
});
