import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { accessRecorder, likeTheAccess } from "#test/trace/record-access.ts";
import { fewRuns } from "#test/trace/record-world.ts";

describe("a page whose project the server refuses", () => {
  it.effect(
    "follows the model through every step",
    () =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder.recordSteps(
          ...(["askForPage", "read", "answer"] as const),
          ...(["askForPage", "revoke", "read", "refuse"] as const),
          ...(["loseProjects", "retry", "admit", "readProjects"] as const),
          ...(["answerProjects", "read", "answer", "disconnect"] as const),
          ...(["waitAMinute", "connect", "revoke"] as const),
          ...(["refuseOpenLine", "admit", "readProjects"] as const),
          ...(["answerProjects", "read", "answer", "waitAMinute"] as const),
          ...(["revoke", "refuseNewLine", "readProjects"] as const),
          "answerProjects"
        );

        yield* Effect.promise(() =>
          expect(trace).toConformTo("spec/refused-projects.spock", {
            ...likeTheAccess,
            requireAllActions: true,
          })
        );
      }),
    60_000
  );

  it.effect("shows nothing old when the check gets lost", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder.recordSteps(
        ...(["revoke", "refuseOpenLine", "loseProjects"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("does not believe an answer from before the last refusal", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder.recordSteps(
        ...(["askForPage", "revoke", "read", "refuseOpenLine"] as const),
        ...(["admit", "readProjects", "revoke", "refuse"] as const),
        ...(["readProjects", "answerProjects"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("waits for the person when it is refused again at once", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder.recordSteps(
        ...(["askForPage", "revoke", "read", "refuse", "admit"] as const),
        ...(["readProjects", "answerProjects", "revoke", "read"] as const),
        ...(["refuse", "admit", "readProjects", "answerProjects"] as const),
        ...(["waitAMinute", "retry", "readProjects"] as const),
        "answerProjects"
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect.prop(
    "follows the model, whatever happens",
    {
      picks: Schema.Array(Schema.Natural).check(
        Schema.isMinLength(30),
        Schema.isMaxLength(80)
      ),
    },
    ({ picks }) =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder.recordAny(picks);

        yield* Effect.promise(() =>
          expect(trace).toConformTo(
            "spec/refused-projects.spock",
            likeTheAccess
          )
        );
      }),
    fewRuns
  );
});
