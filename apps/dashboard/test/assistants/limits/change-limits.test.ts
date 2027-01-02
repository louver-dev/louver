import { expect, layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import type * as Locator from "effect/ui/testing/Locator";

import {
  allProjects,
  connected,
  field,
  named,
  ofClaude,
  ofRelease,
  save,
  savedLimits,
} from "#test/assistants/limits-choice.ts";
import { comeBack, openAssistants } from "#test/setup/browser.ts";
import { bakery, kiosk } from "#test/setup/kiosk.ts";
import { closeEarly, lateAnswer } from "#test/setup/louver/late-answer.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";

const changeDuringSave = Effect.fnUntraced(function* (change: Locator.Locator) {
  const app = yield* openAssistants;
  const mood = yield* ServerMood;

  yield* app.click(ofRelease("Read and change"));

  yield* app.change(allProjects, { checked: false });

  yield* app.change(named("Kiosk"), { checked: true });

  yield* Ref.set(mood, "late");

  yield* app.click(save);

  yield* Ref.set(mood, "well");

  yield* app.change(change, { checked: true });

  yield* lateAnswer;

  yield* app.expect(ofRelease("Read and change, Kiosk")).toExist();

  return app;
});

layer(connected, { buildPerTest: true })(
  "the form for limits, after a slow save",
  (it) => {
    it.effect("stays open, and the next save takes the right to change", () =>
      Effect.gen(function* () {
        const app = yield* changeDuringSave(field("Read only"));

        yield* app.expect(field("Read only")).toBeChecked();

        yield* app.click(save);

        yield* app.expect(save).toBeAbsent();

        const limits = yield* savedLimits;

        expect(limits).toStrictEqual([
          { projects: [kiosk.id], readOnly: true },
        ]);
      })
    );

    it.effect("stays open for another project, too", () =>
      Effect.gen(function* () {
        const app = yield* changeDuringSave(named("Bakery"));

        yield* app.click(save);

        const limits = yield* savedLimits;

        expect(limits).toStrictEqual([
          { projects: [kiosk.id, bakery.id], readOnly: false },
        ]);
      })
    );

    it.effect("stays open for the next one with the same limits", () =>
      Effect.gen(function* () {
        const app = yield* openAssistants;

        yield* app.click(ofClaude("1", "Read and change"));

        yield* app.change(field("Read only"), { checked: true });

        yield* app.change(allProjects, { checked: false });

        yield* app.change(named("Kiosk"), { checked: true });

        yield* closeEarly(app, save);

        yield* app.click(ofClaude("2", "Read only, Kiosk"));

        yield* lateAnswer;

        yield* app.expect(ofClaude("1", "Read only, Kiosk")).toExist();

        yield* app.expect(save).toExist();
      })
    );

    it.effect("opens with the second save if the list shows the first", () =>
      Effect.gen(function* () {
        const app = yield* changeDuringSave(field("Read only"));
        const mood = yield* ServerMood;

        yield* Effect.addFinalizer(() => TestClock.adjust("1 minute"));

        yield* TestClock.adjust("20 seconds");

        yield* Ref.set(mood, "late");

        yield* app.click(save);

        yield* Ref.set(mood, "well");

        yield* TestClock.adjust("2 seconds");

        yield* comeBack;

        yield* app.expect(ofRelease("Read and change, Kiosk")).toExist();

        yield* Ref.set(mood, "gone");

        yield* lateAnswer;

        yield* app.click(ofRelease("Read and change, Kiosk"));

        yield* app.expect(field("Read only")).toBeChecked();
      })
    );
  }
);
