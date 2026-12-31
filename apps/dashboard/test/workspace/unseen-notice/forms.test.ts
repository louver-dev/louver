import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { takenKey } from "#test/setup/louver/flags.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { flagPage, withNewCheckout } from "#test/setup/new-checkout.ts";
import { detailsForm, openDetails } from "#test/setup/pages/details-form.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const name = HtmlLocator.label("Name", { exact: false });
const unsaved = Locator.text(/^Louver did not confirm one of your changes/u);

for (const { free, taken, what } of [
  { free: "Gift cards", taken: takenKey, what: "flag" },
  { free: "Staff", taken: "Beta", what: "segment" },
]) {
  layer(browserAt(`/projects/kiosk/${what}s`, { isSignedIn: true }), {
    buildPerTest: true,
  })(`a new ${what} that was not saved`, (it) => {
    const open = button(`New ${what}`);
    const save = button(`Create ${what}`);

    it.effect.each([
      { isLost: true, typed: free, why: "that got lost" },
      { isLost: false, typed: taken, why: "whose key was taken" },
    ])("$why shows after the person closed the form", ({ isLost, typed }) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, typed);

        yield* closeEarly(app, save, { isLost });

        yield* lateAnswer;

        yield* app.expect(unsaved).toExist();

        yield* app.click(open);

        yield* app.expect(name).toHaveValue("");

        yield* app.expect(save).toHaveAttribute("aria-disabled", false);
      })
    );
  });
}

layer(browserAt("/projects/kiosk/segments", { isSignedIn: true }), {
  buildPerTest: true,
})("the form for a new segment", (it) => {
  const open = button("New segment");

  it.effect.each([
    {
      isLost: true,
      problem:
        "Louver did not answer. It may have worked anyway, so check before you try again.",
      segment: "Staff",
    },
    {
      isLost: false,
      problem: "Another segment already has this key.",
      segment: "Beta",
    },
  ])(
    "says why it was not saved if the person opened it again: $problem",
    ({ isLost, problem, segment }) =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(open);

        yield* app.type(name, segment);

        yield* closeEarly(app, button("Create segment"), { isLost });

        yield* app.click(open);

        yield* lateAnswer;

        yield* app.expect(Locator.text(problem)).toExist();

        yield* app.expect(unsaved).toBeAbsent();
      })
  );
});

const loseNewName = Effect.gen(function* () {
  const app = yield* openDetails;

  yield* app.type(detailsForm.name, "Night owls");

  yield* closeEarly(app, detailsForm.save, { isLost: true });

  return app;
});

for (const { address, saved, what } of [
  { address: flagPage, saved: "New checkout", what: "flag" },
  {
    address: "/projects/kiosk/segments/beta",
    saved: "Beta testers",
    what: "segment",
  },
]) {
  layer(browserAt(address, withNewCheckout), { buildPerTest: true })(
    `a new name of a ${what} that was not saved`,
    (it) => {
      it.effect("shows after the person closed the form", () =>
        Effect.gen(function* () {
          const app = yield* loseNewName;

          yield* lateAnswer;

          yield* app.expect(unsaved).toExist();

          yield* app.click(detailsForm.open);

          yield* app.expect(detailsForm.name).toHaveValue(saved);

          yield* app
            .expect(detailsForm.save)
            .toHaveAttribute("aria-disabled", false);
        })
      );

      it.effect("shows only in the form if the person opened it again", () =>
        Effect.gen(function* () {
          const app = yield* loseNewName;

          yield* app.click(detailsForm.open);

          yield* lateAnswer;

          yield* app.expect(detailsForm.error).toExist();

          yield* app.expect(detailsForm.name).toHaveValue("Night owls");

          yield* app.expect(unsaved).toBeAbsent();
        })
      );
    }
  );
}
