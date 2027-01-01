import { describe, expect, layer, it as test } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";

import { allProjects } from "#dashboard/projects/queries/projects/all-projects.ts";
import { returnLater } from "#test/setup/away.ts";
import { browserAt, openApp } from "#test/setup/browser.ts";
import { arcadeOf } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button } from "#test/setup/pages/by-name.ts";
import {
  projectQuestions,
  withArcades,
} from "#test/setup/pages/project-list.ts";

const { role } = HtmlLocator;

const sizes = [
  { arcades: 9, asked: ["projects.page"] },
  { arcades: 12, asked: ["projects.page", "projects.list"] },
];

for (const { arcades, asked } of sizes) {
  layer(browserAt("/assistants", withArcades(arcades)), { buildPerTest: true })(
    `a new token of a person with ${arcades + 1} projects`,
    (it) => {
      it.effect("can use each of them", () =>
        Effect.gen(function* () {
          const app = yield* openApp;

          yield* app.click(button("Create token"));

          yield* app.click(role("checkbox", { name: /^All projects/u }));

          yield* app
            .expect(role("checkbox", { name: /^(?:Arcade|Kiosk)/u }))
            .toHaveCount(arcades + 1);

          const calls = yield* projectQuestions;

          expect(calls).toStrictEqual(asked);
        })
      );

      it.effect("can still use them while the server is gone", () =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const mood = yield* ServerMood;

          yield* app.click(button("Create token"));

          yield* app.click(role("checkbox", { name: /^All projects/u }));

          yield* Ref.set(mood, "gone");

          yield* returnLater;

          yield* app
            .expect(role("checkbox", { name: /^(?:Arcade|Kiosk)/u }))
            .toHaveCount(arcades + 1);
        })
      );
    }
  );
}

const first = {
  asked: 10,
  count: 12,
  digest: "first",
  question: { query: "" },
  rows: Arr.makeBy(10, arcadeOf),
  total: 12,
};

describe("a list of all projects with another number than the first part", () => {
  test.each([
    { hasFailed: false, isCurrent: true, known: 12, waiting: false },
    { hasFailed: true, isCurrent: false, known: 11, waiting: false },
    { hasFailed: false, isCurrent: false, known: 11, waiting: true },
  ])(
    "counts as current $isCurrent with $known of 12, waiting $waiting",
    ({ hasFailed, isCurrent, known, waiting }) => {
      const read = allProjects.read({
        firstPart: AsyncResult.success(first),
        wholeList: AsyncResult.success(Arr.makeBy(known, arcadeOf), {
          waiting,
        }),
      });

      expect(read).toMatchObject({ hasFailed, isCurrent });
    }
  );
});
