import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import { describeBeta, renameBeta } from "#test/setup/segment-config.ts";

const { role } = HtmlLocator;
const { description, dialog, error, name, news, open, save } = detailsForm;
const heading = (text: string) => role("heading", { name: text });
const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

const saveSlowly = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openDetails>
) {
  const mood = yield* ServerMood;

  yield* app.type(description, "Invited customers");

  yield* Ref.set(mood, "late");

  yield* app.click(save);

  yield* Ref.set(mood, "well");
});

const openRenamed = Effect.tap(openDetails, (app) =>
  app.type(name, "Night owls")
);

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("the details of a segment that a person closes during the save", (it) => {
  it.effect("are not called unsaved when only the answer gets lost", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "mumbling");

      yield* app.click(save);

      yield* app.click(role("button", { name: "Cancel" }));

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

  it.effect("stay open when others have saved only parts of them", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;

      yield* saveSlowly(app);

      yield* describeBeta({ description: "", name: "Night owls" });

      yield* app.expect(heading("Night owls")).toExist();

      yield* describeBeta(
        { description: "Invited customers", name: "Early birds" },
        2
      );

      yield* app.expect(heading("Early birds")).toExist();

      yield* lateAnswer;

      yield* app.expect(error).toHaveText(/^Somebody else has just saved/u);

      yield* app.expect(news).toHaveText(/Name, now Early birds/u);

      yield* app.expect(name).toHaveValue("Night owls");
    })
  );

  it.effect("keep the old name that a person types again after them", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;
      const mood = yield* ServerMood;

      yield* Ref.set(mood, "gone");

      yield* app.click(save);

      yield* app.type(name, "Beta testers");

      yield* Ref.set(mood, "well");

      yield* renameBeta("Night owls");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(heading("Night owls")).toExist();

      yield* describeBeta({ description: "", name: "Early birds" }, 2);

      yield* app.expect(news).toHaveText(/Name, now Early birds/u);

      yield* app.expect(name).toHaveValue("Beta testers");
    })
  );

  it.effect("are done when somebody else saves after them", () =>
    Effect.gen(function* () {
      const app = yield* openRenamed;

      yield* saveSlowly(app);

      yield* describeBeta({
        description: "Invited customers",
        name: "Night owls",
      });

      yield* app.expect(heading("Night owls")).toExist();

      yield* describeBeta(
        { description: "Invited customers", name: "Early birds" },
        2
      );

      yield* app.expect(heading("Early birds")).toExist();

      yield* lateAnswer;

      yield* app.expect(dialog).toBeAbsent();
    })
  );
});
