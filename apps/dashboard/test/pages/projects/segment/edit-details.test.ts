import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import { renameBeta } from "#test/setup/segment-config.ts";

const { description, dialog, error, name, news, open, save, unsaved } =
  detailsForm;

const openRenamed = Effect.tap(openDetails, (app) =>
  app.type(name, "Night owls")
);

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("the details of a segment that two people change", (it) => {
  it.effect("keep what each of them changed", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;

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
      const app = yield* openDetails;

      yield* app.type(name, "Early birds");

      yield* renameBeta("Night owls");

      yield* app
        .expect(news)
        .toHaveText(/your version applies:Name, now Night owls/u);

      yield* app.click(save);

      yield* app.expect(heading("Early birds")).toExist();
    })
  );

  it.effect("are the same with a space at the end", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;

      yield* app.type(name, "Night owls ");

      yield* renameBeta("Night owls");

      yield* app.expect(heading("Night owls")).toExist();

      yield* app.expect(news).toHaveText("");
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

      yield* Ref.set(mood, "late");

      yield* app.click(save);

      yield* TestClock.adjust("15 seconds");

      yield* app.expect(error).toHaveText(/^Somebody else has just saved/u);

      yield* TestClock.adjust("10 seconds");

      yield* app.expect(name).toHaveValue("Night owls");

      yield* app.expect(description).toHaveValue("They try it first.");
    })
  );

  it.effect("are saved although the answer gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openDetails;
      const mood = yield* ServerMood;

      yield* app.type(name, "Early birds ");

      yield* Ref.set(mood, "mute");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(heading("Early birds")).toExist();
    })
  );
});

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("the details of a segment that a person closes during the save", (it) => {
  it.effect("are not called unsaved when only the answer gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "mumbling");

      yield* app.click(save);

      yield* app.click(button("Cancel"));

      yield* lateAnswer;

      yield* app.expect(heading("Night owls")).toExist();

      yield* app.expect(unsaved).toBeAbsent();
    })
  );

  it.effect(
    "are done when only the answer gets lost and the form is open",
    () =>
      Effect.gen(function* () {
        const app = yield* openRenamed;
        const mood = yield* ServerMood;

        yield* Ref.set(mood, "mumbling");

        yield* app.click(save);

        yield* app.expect(heading("Night owls")).toExist();

        yield* lateAnswer;

        yield* app.expect(dialog).toBeAbsent();

        yield* app.expect(unsaved).toBeAbsent();
      })
  );

  it.effect("can be saved again without the live connection", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "deaf");

      yield* TestClock.adjust("1 minute");

      yield* renameBeta("Early birds");

      yield* app.click(save);

      yield* app.expect(news).toHaveText(/Name, now Early birds/u);

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(heading("Night owls")).toExist();
    })
  );

  it.effect("are called unsaved when the server never got them", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;

      yield* closeEarly(app, save, { isLost: true });

      yield* lateAnswer;

      yield* app.expect(unsaved).toExist();
    })
  );

  it.effect("can still be saved after somebody else was faster", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;

      yield* closeEarly(app, save);

      yield* renameBeta("Early birds");

      yield* TestClock.adjust("1 second");

      yield* app.click(open);

      yield* app.expect(news).toHaveText(/Name, now Early birds/u);

      yield* lateAnswer;

      yield* app.expect(error).toHaveText(/^Somebody else has just saved/u);

      yield* app.expect(name).toHaveValue("Night owls");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.expect(heading("Night owls")).toExist();
    })
  );
});
