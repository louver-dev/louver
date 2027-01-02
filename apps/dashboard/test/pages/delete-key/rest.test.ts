import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Locator from "effect/ui/testing/Locator";

import { noPlaces } from "#test/setup/louver/rules/context-keys.ts";

import {
  ada,
  atPage,
  deleteEverywhere,
  places,
  searchFor,
} from "./found-key.ts";

it.effect.each([{ similar: places.similar }, { texts: places.texts }])(
  "the page shows what a deletion leaves: %o",
  (left) =>
    Effect.gen(function* () {
      const app = yield* searchFor(ada);

      yield* deleteEverywhere(app);

      yield* app.expect(Locator.text(/This is what is left\.$/u)).toExist();
    }).pipe(
      Effect.provide(
        atPage({
          places: Effect.succeed({
            ...noPlaces,
            ...left,
            things: places.things,
          }),
          placesAfter: Effect.succeed({ ...noPlaces, ...left }),
        })
      )
    )
);
