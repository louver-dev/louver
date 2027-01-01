import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  accessRecorder,
  likeTheAccess,
} from "#test/trace/access/record-access.ts";
import { fewRuns, somePicks } from "#test/trace/record-world.ts";

describe("a page whose project the server refuses", () => {
  it.effect(
    "follows the model through every step",
    () =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder("Inside").recordSteps(
          ...(["askForPage", "read", "answer"] as const),
          ...(["askForPage", "revoke", "read", "refuse"] as const),
          ...(["loseProjects", "retry", "admit", "readProjects"] as const),
          ...(["answerProjects", "read", "answer", "disconnect"] as const),
          ...(["waitAMinute", "connect", "revoke"] as const),
          ...(["refuseOpenLine", "admit", "readProjects"] as const),
          ...(["answerProjects", "read", "answer", "waitAMinute"] as const),
          ...(["askForProjects", "readProjects of many"] as const),
          ...(["answerProjects", "readKey", "answerKey", "revoke"] as const),
          ...(["refuseNewLine", "readKey", "answerKey", "turnPage"] as const),
          ...(["loseKey", "retry", "loseProjects"] as const),
          ...(["admit", "readKey", "answerKey", "revoke"] as const),
          ...([
            "refuseNewLine",
            "readProjects of many",
            "answerProjects",
          ] as const),
          ...(["readKey", "answerKey", "leave for the profile"] as const),
          ...(["enter", "leave for another project"] as const),
          ...(["enter from the menu", "leave the workspace"] as const),
          ...([
            "enter back",
            "admit",
            "readKey",
            "answerKey",
            "giveUp",
          ] as const)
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
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["revoke", "refuseOpenLine", "loseProjects"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("does not believe an answer from before the last refusal", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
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
      const trace = yield* accessRecorder("Inside").recordSteps(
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
    { ...somePicks, start: Schema.Literals(["Inside", "Other"]) },
    ({ picks, start }) =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder(start).recordAny(picks);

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

describe("a project that is not among the first ones", () => {
  it.effect("does not believe an answer by key from before a refusal", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["waitAMinute", "askForProjects", "readProjects of many"] as const),
        ...(["answerProjects", "readKey", "answerKey", "read"] as const),
        ...(["answer", "connect", "askForPage", "revoke", "read"] as const),
        ...(["refuseOpenLine", "admit", "readKey", "revoke"] as const),
        ...(["refuse", "readKey", "answerKey"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("stays away when a list without it is the first answer", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["waitAMinute", "askForProjects", "readProjects of many"] as const),
        ...(["answerProjects", "readKey", "answerKey"] as const),
        ...(["leave for another project", "enter", "revoke"] as const),
        ...(["read", "refuse", "readProjects", "answerProjects"] as const),
        ...(["loseKey", "leave the workspace", "enter back"] as const),
        ...(["readKey", "answerKey", "leave for the profile"] as const),
        ...(["admit", "enter", "readKey", "answerKey"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("does not believe a list from before it was missing", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["waitAMinute", "askForProjects", "readProjects of many"] as const),
        ...(["answerProjects", "readKey", "answerKey"] as const),
        ...(["read", "answer", "waitAMinute", "askForProjects"] as const),
        ...(["readProjects", "revoke", "readKey", "answerKey"] as const),
        ...(["readProjects", "answerProjects"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect("is asked for again on the way back when it was missing", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["waitAMinute", "askForProjects", "readProjects of many"] as const),
        ...(["answerProjects", "revoke", "readKey", "answerKey"] as const),
        ...(["leave the workspace", "admit", "enter back"] as const),
        ...(["readKey", "answerKey"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );

  it.effect(
    "stays open when the project leaves the first ones on the way back",
    () =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder("Inside").recordSteps(
          ...(["waitAMinute", "leave the workspace", "enter back"] as const),
          ...([
            "readProjects of many",
            "answerProjects",
            "readKey",
            "answerKey",
          ] as const)
        );

        yield* Effect.promise(() =>
          expect(trace).toConformTo(
            "spec/refused-projects.spock",
            likeTheAccess
          )
        );
      })
  );

  it.effect(
    "asks again for everything that got lost when the person returns",
    () =>
      Effect.gen(function* () {
        const trace = yield* accessRecorder("Inside").recordSteps(
          ...([
            "waitAMinute",
            "askForProjects",
            "readProjects of many",
          ] as const),
          ...(["answerProjects", "loseKey", "read", "answer"] as const),
          ...([
            "waitAMinute",
            "askForProjects",
            "loseKey",
            "loseProjects",
          ] as const),
          ...([
            "leave for the profile",
            "enter",
            "readProjects of many",
          ] as const),
          ...(["answerProjects", "readKey", "answerKey"] as const)
        );

        yield* Effect.promise(() =>
          expect(trace).toConformTo(
            "spec/refused-projects.spock",
            likeTheAccess
          )
        );
      })
  );

  it.effect("comes back by itself when it was missing after two refusals", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Inside").recordSteps(
        ...(["waitAMinute", "askForProjects", "readProjects of many"] as const),
        ...(["answerProjects", "readKey", "answerKey", "read"] as const),
        ...(["answer", "connect", "askForPage", "revoke"] as const),
        ...(["refuseOpenLine", "admit", "readProjects of many"] as const),
        ...(["answerProjects", "readKey", "answerKey", "revoke"] as const),
        ...([
          "read",
          "refuse",
          "readProjects of many",
          "answerProjects",
        ] as const),
        ...(["readKey", "answerKey", "leave for the profile"] as const),
        ...(["admit", "enter", "readKey", "answerKey"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );
});

describe("a project that the person gives up", () => {
  it.effect("comes back only when the person can see it again", () =>
    Effect.gen(function* () {
      const trace = yield* accessRecorder("Other").recordSteps(
        ...(["enter", "read", "answer", "connect", "giveUp"] as const),
        ...(["readProjects", "answerProjects", "enter", "readKey"] as const),
        ...(["answerKey", "admit", "turnPage", "readKey"] as const),
        ...(["answerKey", "readProjects", "answerProjects"] as const),
        ...(["read", "answer", "giveUp", "loseProjects"] as const)
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/refused-projects.spock", likeTheAccess)
      );
    })
  );
});
