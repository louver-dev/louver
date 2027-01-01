import { expect, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";

import {
  atStart,
  change,
  count,
  hiddenNote,
  hiddenNotes,
  named,
  save,
  savedLimits,
} from "#test/assistants/limits-choice.ts";
import { openApp } from "#test/setup/browser.ts";
import { arcadeOf, kiosk } from "#test/setup/kiosk.ts";

const arcades = (length: number) =>
  Arr.makeBy(length, (at) => arcadeOf(at + 1));

layer(atStart(60, { chosen: arcades(51) }), { buildPerTest: true })(
  "the form for limits with 51 chosen projects",
  (it) => {
    it.effect("finds all of them", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(change("51 projects"));

        yield* app.expect(count("51 projects chosen")).toExist();

        yield* app.expect(named("Arcade 50")).toBeChecked();

        yield* app.expect(hiddenNotes).toBeAbsent();
      })
    );
  }
);

const most = arcades(200);

layer(atStart(212, { chosen: [kiosk, ...most], hidden: most }), {
  buildPerTest: true,
})("the form for limits with 201 chosen projects", (it) => {
  it.effect("is sent if the person can see only the first one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(change("Kiosk"));

      yield* app.expect(hiddenNotes).toExist();

      yield* app.click(save);

      yield* app.expect(save).toBeAbsent();

      const limits = yield* savedLimits;

      expect(limits).toStrictEqual([
        {
          projects: Arr.map([kiosk, ...most], ({ id }) => id),
          readOnly: true,
        },
      ]);
    })
  );
});

layer(atStart(212, { chosen: [kiosk, ...most], hidden: [kiosk] }), {
  buildPerTest: true,
})("the form for limits with 201 chosen projects", (it) => {
  it.effect("says that the person cannot see the first one", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(change("200 projects"));

      yield* app.expect(count("201 projects chosen")).toExist();

      yield* app.expect(hiddenNote).toExist();
    })
  );
});
