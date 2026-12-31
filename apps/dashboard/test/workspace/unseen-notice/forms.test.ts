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

const expectNoticeAndEmptyForm = Effect.fnUntraced(function* (
  what: "flag" | "segment",
  { isLost, typed }: { readonly isLost: boolean; readonly typed: string }
) {
  const app = yield* openApp;
  const open = button(`New ${what}`);
  const save = button(`Create ${what}`);

  yield* app.click(open);

  yield* app.type(name, typed);

  yield* closeEarly(app, save, { isLost });

  yield* lateAnswer;

  yield* app.expect(unsaved).toExist();

  yield* app.click(open);

  yield* app.expect(name).toHaveValue("");

  yield* app.expect(save).toHaveAttribute("aria-disabled", false);
});

layer(browserAt("/projects/kiosk/flags", { isSignedIn: true }), {
  buildPerTest: true,
})("a new flag that was not saved", (it) => {
  it.effect.each([
    { isLost: true, typed: "Gift cards", why: "that got lost" },
    {
      isLost: false,
      typed: takenKey,
      why: "whose key was taken",
    },
  ])("$why shows after the person closed the form", (row) =>
    expectNoticeAndEmptyForm("flag", row)
  );
});

layer(browserAt("/projects/kiosk/segments", { isSignedIn: true }), {
  buildPerTest: true,
})("a new segment that was not saved", (it) => {
  it.effect.each([
    { isLost: true, typed: "Staff", why: "that got lost" },
    {
      isLost: false,
      typed: "Beta",
      why: "whose key was taken",
    },
  ])("$why shows after the person closed the form", (row) =>
    expectNoticeAndEmptyForm("segment", row)
  );
});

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

const expectNoticeAndName = Effect.fnUntraced(function* (saved: string) {
  const app = yield* loseNewName;

  yield* lateAnswer;

  yield* app.expect(unsaved).toExist();

  yield* app.click(detailsForm.open);

  yield* app.expect(detailsForm.name).toHaveValue(saved);

  yield* app.expect(detailsForm.save).toHaveAttribute("aria-disabled", false);
});

const expectErrorInForm = Effect.gen(function* () {
  const app = yield* loseNewName;

  yield* app.click(detailsForm.open);

  yield* lateAnswer;

  yield* app.expect(detailsForm.error).toExist();

  yield* app.expect(detailsForm.name).toHaveValue("Night owls");

  yield* app.expect(unsaved).toBeAbsent();
});

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "a new name of a flag that was not saved",
  (it) => {
    it.effect("shows after the person closed the form", () =>
      expectNoticeAndName("New checkout")
    );

    it.effect(
      "shows only in the form if the person opened it again",
      () => expectErrorInForm
    );
  }
);

layer(browserAt("/projects/kiosk/segments/beta", withNewCheckout), {
  buildPerTest: true,
})("a new name of a segment that was not saved", (it) => {
  it.effect("shows after the person closed the form", () =>
    expectNoticeAndName("Beta testers")
  );

  it.effect(
    "shows only in the form if the person opened it again",
    () => expectErrorInForm
  );
});
