import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { likeThePage, pageRecorder } from "#test/trace/record-page.ts";
import { fewRuns, somePicks } from "#test/trace/record-world.ts";

describe("a page that shows a part of a list", () => {
  it.effect(
    "follows the model through every step",
    () =>
      Effect.gen(function* () {
        const trace = yield* pageRecorder.recordSteps(
          ...(["fail first", "retry", "read first", "answer first"] as const),
          ...(["connect", "hear 1"] as const),
          ...(["pick third", "read third", "save", "hear 2"] as const),
          ...(["answer third", "read third", "answer third"] as const),
          ...(["pick second", "fail second", "tryAgain"] as const),
          ...([
            "read second",
            "answer second",
            "save",
            "disconnect",
            "connect",
          ] as const),
          ...(["hear 3", "leave", "read second", "answer second"] as const),
          "comeBack"
        );

        yield* Effect.promise(() =>
          expect(trace).toConformTo("spec/kept-pages.spock", {
            ...likeThePage,
            requireAllActions: true,
          })
        );
      }),
    60_000
  );

  it.effect("keeps the last answer current while the next one loads", () =>
    Effect.gen(function* () {
      const trace = yield* pageRecorder.recordSteps(
        ...(["read first", "answer first", "connect", "save"] as const),
        ...(["hear 2", "pick second", "read first", "answer first"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/kept-pages.spock", likeThePage)
      );
    })
  );

  it.effect.prop(
    "follows the model, whatever happens",
    somePicks,
    ({ picks }) =>
      Effect.gen(function* () {
        const trace = yield* pageRecorder.recordAny(picks);

        yield* Effect.promise(() =>
          expect(trace).toConformTo("spec/kept-pages.spock", likeThePage)
        );
      }),
    fewRuns
  );
});
