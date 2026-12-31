import { describe, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as TestHost from "effect/ui/testing/TestHost";

import { browserAt } from "#test/setup/browser.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import {
  flagPage,
  renameNewCheckout,
  withNewCheckout,
} from "#test/setup/new-checkout.ts";
import { heading } from "#test/setup/pages/by-name.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";
import { describeBeta } from "#test/setup/segment-config.ts";

const { description, dialog, error, name, news, save, unsaved } = detailsForm;

const saveSlowly = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openDetails>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "late");

  yield* Effect.addFinalizer(() => lateAnswer);

  yield* app.click(save);

  yield* Ref.set(mood, "well");
});

const loseSave = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openDetails>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "gone");

  yield* app.click(save);

  yield* app.expect(error).toExist();

  yield* Ref.set(mood, "well");

  yield* TestClock.adjust("1 minute");
});

const saveUnseen = Effect.fnUntraced(function* (
  app: Effect.Success<typeof openDetails>
) {
  const mood = yield* ServerMood;

  yield* Ref.set(mood, "failing");

  yield* app.click(save);

  yield* app.expect(error).toExist();

  yield* Ref.set(mood, "well");
});

const openNamed = Effect.tap(openDetails, (app) =>
  app.type(name, "Night owls")
);

const openDescribed = Effect.tap(openNamed, (app) =>
  app.type(description, "Invited customers")
);

const kinds = [
  {
    before: "The new way to pay.",
    change: renameNewCheckout,
    known: "New checkout",
    page: flagPage,
    type: "flag",
  },
  {
    before: "",
    change: describeBeta,
    known: "Beta testers",
    page: "/projects/kiosk/segments/beta",
    type: "segment",
  },
];

describe.each(kinds)(
  "the details of a $type",
  ({ before, change, known, page }) => {
    layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
      "that several people save",
      (it) => {
        it.effect("stay open when others have saved only parts of them", () =>
          Effect.gen(function* () {
            const app = yield* openDescribed;

            yield* saveSlowly(app);

            yield* change({ description: before, name: "Night owls" });

            yield* app.expect(heading("Night owls")).toExist();

            yield* change(
              { description: "Invited customers", name: "Early birds" },
              2
            );

            yield* app.expect(heading("Early birds")).toExist();

            yield* lateAnswer;

            yield* app
              .expect(error)
              .toHaveText(/^Somebody else has just saved/u);

            yield* app.expect(news).toHaveText(/Name, now Early birds/u);

            yield* app.expect(name).toHaveValue("Night owls");
          })
        );

        it.effect(
          "keep the old name that a person types again after them",
          () =>
            Effect.gen(function* () {
              const app = yield* openNamed;

              yield* loseSave(app);

              yield* app.type(name, known);

              yield* change({ description: before, name: "Night owls" });

              yield* app.expect(heading("Night owls")).toExist();

              yield* change({ description: before, name: "Early birds" }, 2);

              yield* app.expect(news).toHaveText(/Name, now Early birds/u);

              yield* app.expect(name).toHaveValue(known);
            })
        );

        it.effect("stay open when the person takes back a lost save", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* loseSave(app);

            yield* app.type(name, known);

            yield* change({ description: "Regulars", name: known });

            yield* app.expect(description).toHaveValue("Regulars");

            yield* change({ description: "Regulars", name: "Early birds" }, 2);

            yield* app.expect(name).toHaveValue("Early birds");
          })
        );

        it.effect("take over a later name once theirs is saved", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* loseSave(app);

            yield* app.type(description, "Invited customers");

            yield* change({ description: before, name: "Night owls" });

            yield* app.expect(heading("Night owls")).toExist();

            yield* change({ description: before, name: "Early birds" }, 2);

            yield* app.expect(name).toHaveValue("Early birds");

            yield* app.expect(description).toHaveValue("Invited customers");
          })
        );

        it.effect("follow others who put back what the person left alone", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveSlowly(app);

            yield* change({ description: "Regulars", name: known });

            yield* app.expect(description).toHaveValue("Regulars");

            yield* change({ description: before, name: known }, 2);

            yield* app.expect(description).toHaveValue(before);

            yield* lateAnswer;

            yield* app.expect(name).toHaveValue("Night owls");
          })
        );

        it.effect("are done when the server had them before a second try", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveUnseen(app);

            yield* app.click(save);

            yield* app.expect(heading("Night owls")).toExist();

            yield* app.expect(dialog).toBeAbsent();
          })
        );

        it.effect("keep the old name that a person sends after them", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveUnseen(app);

            yield* app.type(name, known);

            yield* app.click(save);

            yield* app.expect(heading("Night owls")).toExist();

            yield* app.expect(name).toHaveValue(known);
          })
        );

        it.effect("name no part that is the same again", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* change({ description: before, name: "Early birds" });

            yield* app.expect(news).toHaveText(/Name, now Early birds/u);

            yield* change({ description: "Regulars", name: "Night owls" }, 2);

            yield* app.expect(description).toHaveValue("Regulars");

            yield* app.expect(news).toHaveText(/is up to date here\.$/u);
          })
        );

        it.effect("are done also if others change the rest twice", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveSlowly(app);

            yield* change({ description: "Regulars", name: "Night owls" });

            yield* app.expect(heading("Night owls")).toExist();

            yield* change({ description: "Everybody", name: "Night owls" }, 2);

            yield* TestHost.settle;

            yield* lateAnswer;

            yield* app.expect(dialog).toBeAbsent();

            yield* app.expect(unsaved).toBeAbsent();
          })
        );

        it.effect("are done when somebody else saves after them", () =>
          Effect.gen(function* () {
            const app = yield* openDescribed;

            yield* saveSlowly(app);

            yield* change({
              description: "Invited customers",
              name: "Night owls",
            });

            yield* app.expect(heading("Night owls")).toExist();

            yield* change(
              { description: "Invited customers", name: "Early birds" },
              2
            );

            yield* app.expect(heading("Early birds")).toExist();

            yield* lateAnswer;

            yield* app.expect(dialog).toBeAbsent();

            yield* app.expect(unsaved).toBeAbsent();
          })
        );
      }
    );
  }
);

describe.each(kinds)(
  "the details of a $type",
  ({ before, change, known, page }) => {
    layer(browserAt(page, withNewCheckout), { buildPerTest: true })(
      "that others save after a refusal",
      (it) => {
        it.effect("stay open when others go on after the refusal", () =>
          Effect.gen(function* () {
            const app = yield* openDescribed;

            yield* saveSlowly(app);

            yield* change({ description: before, name: "Night owls" });

            yield* app.expect(heading("Night owls")).toExist();

            yield* lateAnswer;

            yield* app.expect(error).toExist();

            yield* change(
              { description: "Invited customers", name: "Early birds" },
              2
            );

            yield* app.expect(news).toHaveText(/Name, now Early birds/u);

            yield* app.expect(name).toHaveValue("Night owls");
          })
        );

        it.effect("stay open when others go on after a second refusal", () =>
          Effect.gen(function* () {
            const app = yield* openDescribed;

            yield* saveSlowly(app);

            yield* change({ description: before, name: "Night owls" });

            yield* app.expect(heading("Night owls")).toExist();

            yield* lateAnswer;

            yield* app.expect(error).toExist();

            yield* saveSlowly(app);

            yield* change(
              { description: "Invited customers", name: "Early birds" },
              2
            );

            yield* lateAnswer;

            yield* app.expect(news).toHaveText(/Name, now Early birds/u);

            yield* app.expect(name).toHaveValue("Night owls");
          })
        );

        it.effect("replace a refused name that somebody else saved", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveSlowly(app);

            yield* change({ description: "Regulars", name: known });

            yield* lateAnswer;

            yield* app.type(name, "Early birds");

            yield* change({ description: "Regulars", name: "Night owls" }, 2);

            yield* app.expect(heading("Night owls")).toExist();

            yield* app.expect(news).toHaveText(/is up to date here\.$/u);

            yield* app.click(save);

            yield* app.expect(heading("Early birds")).toExist();
          })
        );

        it.effect("name what others saved and the person took back", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveSlowly(app);

            yield* change({ description: "Regulars", name: known });

            yield* lateAnswer;

            yield* app.type(name, known);

            yield* change({ description: "Regulars", name: "Night owls" }, 2);

            yield* app.expect(news).toHaveText(/Name, now Night owls/u);

            yield* app.expect(name).toHaveValue(known);
          })
        );

        it.effect("keep the name of others that the person took over", () =>
          Effect.gen(function* () {
            const app = yield* openNamed;

            yield* saveSlowly(app);

            yield* change({ description: before, name: "Early birds" });

            yield* lateAnswer;

            yield* app.type(name, "Early birds");

            yield* app.type(description, "Invited customers");

            yield* saveSlowly(app);

            yield* change({ description: before, name: "Regulars" }, 2);

            yield* lateAnswer;

            yield* app.expect(news).toHaveText(/Name, now Regulars/u);

            yield* app.expect(name).toHaveValue("Early birds");
          })
        );
      }
    );
  }
);
