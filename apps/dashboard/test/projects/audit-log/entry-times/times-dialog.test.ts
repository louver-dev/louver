import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { openApp } from "#test/setup/browser.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";

import { pageAt, timesDialog } from "./parts.ts";

const { role } = HtmlLocator;

const { dialog, loss, noLoss, opener, others, problem, save, signIns } =
  timesDialog;

const anyLoss = Locator.text(/^Right now/u);

const inDialog = Locator.inside(dialog);

const unavailable = Locator.text(/^Louver does not answer/u);

const news = button("Show 1 new change");

const sentence = (times: string) =>
  Locator.text(`Lena Hofmann changed how long entries stay. ${times}.`);

layer(
  Layer.suspend(() => pageAt("/audit-log")),
  { buildPerTest: true }
)("the time that entries stay", (it) => {
  it.effect("says how many entries a shorter time deletes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(opener);

      yield* app.expect(others).toHaveValue("forever");

      yield* app.expect(anyLoss).toBeAbsent();

      yield* app.change(others, "365 days");

      yield* app.expect(loss("2 entries are")).toExist();

      yield* app.change(others, "730 days");

      yield* app.expect(noLoss).toExist();

      yield* app.change(others, "forever");

      yield* app.expect(anyLoss).toBeAbsent();
    })
  );

  it.effect("cannot be saved before the person knows what it deletes", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* app.expect(loss("1 entry is")).toExist();

      yield* app.change(signIns, "90 days");

      yield* TestClock.adjust("6 seconds");

      yield* Ref.set(mood, "fading");

      yield* app.change(signIns, "30 days");

      yield* app.expect(save).toHaveAttribute("aria-disabled", "true");

      yield* lateAnswer;

      yield* app.expect(anyLoss).toBeAbsent();

      yield* app.expect(save).toHaveAttribute("aria-disabled", "true");

      yield* lateAnswer;

      yield* app.expect(unavailable.pipe(inDialog)).toExist();

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(loss("1 entry is")).toExist();
    })
  );

  it.effect("is saved, and the log says so", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(opener);

      yield* app.change(others, "730 days");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(news);

      yield* app
        .expect(sentence("Sign-ins: 90 days, all others: 2 years"))
        .toExist();

      yield* app.click(opener);

      yield* app.expect(others).toHaveValue("730 days");

      yield* app.change(others, "forever");

      yield* app.change(others, "730 days");

      yield* app.expect(anyLoss).toBeAbsent();
    })
  );

  it.effect("forgets what the person picked and did not save", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* app.click(button("Cancel"));

      yield* app.click(opener);

      yield* app.expect(signIns).toHaveValue("90 days");
    })
  );

  it.effect("keeps the picks when the server does not answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* app.expect(loss("1 entry is")).toExist();

      yield* Ref.set(mood, "gone");

      yield* app.click(save);

      yield* app.expect(problem).toHaveText(/./u);

      yield* app.expect(signIns).toHaveValue("30 days");

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.click(save);

      yield* app.click(news);

      yield* app
        .expect(sentence("Sign-ins: 30 days, all others: forever"))
        .toExist();
    })
  );

  it.effect("says that a save got lost until the person picks again", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* app.expect(loss("1 entry is")).toExist();

      yield* Ref.set(mood, "fading");

      yield* app.click(save);

      yield* Ref.set(mood, "well");

      yield* lateAnswer;

      yield* app.expect(loss("1 entry is")).toExist();

      yield* app.expect(problem).toHaveText(/./u);

      yield* app.expect(signIns).toHaveValue("30 days");

      yield* app.change(signIns, "180 days");

      yield* app.expect(problem).toHaveText("");
    })
  );

  it.effect("can change again while the server works on the first one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* closeEarly(app, save);

      yield* app.click(opener);

      yield* lateAnswer;

      yield* app.expect(signIns).toHaveValue("30 days");

      yield* app.change(others, "365 days");

      yield* app.expect(others).toHaveValue("365 days");
    })
  );

  it.effect("stays open for a time that is picked during a slow save", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* app.expect(loss("1 entry is")).toExist();

      yield* Ref.set(mood, "late");

      yield* app.click(save);

      yield* Ref.set(mood, "well");

      yield* app.change(signIns, "90 days");

      yield* lateAnswer;

      yield* app.expect(signIns).toHaveValue("90 days");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(opener);

      yield* app.expect(signIns).toHaveValue("90 days");
    })
  );

  it.effect("keeps a time that is picked before the saved one is back", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* Ref.set(mood, "late");

      yield* app.click(save);

      yield* app.change(others, "365 days");

      yield* lateAnswer;

      yield* app.change(signIns, "forever");

      yield* app.change(signIns, "90 days");

      yield* Ref.set(mood, "well");

      yield* TestClock.adjust("1 minute");

      yield* app.expect(signIns).toHaveValue("90 days");
    })
  );

  it.effect("closes when a save without an answer turns out to be there", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* Ref.set(mood, "mute");

      yield* app.click(save);

      yield* app.expect(dialog).toBeAbsent();

      yield* app.click(opener);

      yield* app.expect(signIns).toHaveValue("30 days");
    })
  );

  it.effect("tells a person who has closed it that the save is unsure", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* closeEarly(app, save, { isLost: true });

      yield* lateAnswer;

      yield* app
        .expect(Locator.text(/^Louver did not confirm one of your changes\./u))
        .toExist();
    })
  );
});

layer(pageAt("/projects/kiosk/audit-log"))("the log of a project", (it) => {
  it.effect("does not offer a time that counts for all projects", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(role("link", { name: "Everything" })).toExist();

      yield* app.expect(opener).toBeAbsent();
    })
  );
});
