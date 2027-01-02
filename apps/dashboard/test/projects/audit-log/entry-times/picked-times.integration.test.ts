import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  likeTheTimes,
  recordAnyTimes,
  recordTimes,
} from "#test/trace/record-times.ts";
import { fewRuns, manyPicks } from "#test/trace/record-world.ts";

describe("the times that an owner picks", () => {
  it.effect("follow the model through every step", () => {
    const trace = recordTimes(
      ...(["pickSignInsForever", "save", "pickOthersForever"] as const),
      ...(["serve", "receive", "pickSignInsDays", "refresh"] as const),
      ...(["othersSaveOthersForever", "save", "serve", "lose"] as const),
      ...(["othersSaveSignInsForever", "refresh", "pickOthersDays"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/entry-times.spock", {
        ...likeTheTimes,
        requireAllActions: true,
      })
    );
  });

  it.effect.prop(
    "follow the model, whatever happens",
    manyPicks,
    ({ picks }) =>
      Effect.promise(() =>
        expect(recordAnyTimes(picks)).toConformTo(
          "spec/entry-times.spock",
          likeTheTimes
        )
      ),
    fewRuns
  );
});
