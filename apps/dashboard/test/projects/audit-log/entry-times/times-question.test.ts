import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as Locator from "effect/ui/testing/Locator";

import { openApp } from "#test/setup/browser.ts";
import { lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

import { pageAt, timesDialog } from "./parts.ts";

const { dialog, opener, problem, save, signIns } = timesDialog;

const inDialog = Locator.inside(dialog);

const loading = Locator.text(/^Loading/u).pipe(inDialog);

layer(
  Layer.suspend(() => pageAt("/audit-log")),
  { buildPerTest: true }
)("the dialog for the times after a save got lost", (it) => {
  it.effect("says once that Louver does not answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* Ref.set(mood, "fading");

      yield* app.click(save);

      yield* lateAnswer;

      yield* app.expect(problem).toHaveText(/^Louver did not answer\./u);

      yield* app.expect(loading).toExist();

      yield* TestClock.adjust("9500 millis");

      yield* app.expect(loading).toBeAbsent();

      yield* app.expect(Locator.text(/^Louver does not answer/u)).toBeAbsent();
    })
  );

  it.effect("says both if a save gets lost and the server fails then", () =>
    Effect.gen(function* () {
      const app = yield* openApp;
      const mood = yield* ServerMood;

      yield* app.click(opener);

      yield* app.change(signIns, "30 days");

      yield* Ref.set(mood, "fading");

      yield* app.click(save);

      yield* Ref.set(mood, "down");

      yield* lateAnswer;

      yield* TestClock.adjust("1 minute");

      yield* app.expect(problem).toHaveText(/^Louver did not answer\./u);

      yield* app
        .expect(inDialog(Locator.text(/^An error happened on the server/u)))
        .toExist();
    })
  );
});
