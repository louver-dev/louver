import { assert, expect } from "@effect/vitest";
import { columnsWith } from "@louver/db/test-find-text";
import { databaseAudit } from "@louver/server/audit";
import { CallerSession } from "@louver/server/caller-session";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Tracer from "effect/Tracer";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import { createSteps, watchQueries } from "#test/context-key/key-steps.ts";
import {
  ada,
  addOlder,
  addOlderMembers,
  inSecondStep,
  moreThanOneStep,
  onlyAda,
  unwanted,
} from "#test/setup/ada.ts";
import { onSqlite } from "#test/setup/databases.ts";
import { Services, outcomeOf, withMembers } from "#test/setup/shop.ts";
import { step } from "#test/setup/trace.ts";

const WithAudit = ContextKeys.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provide(databaseAudit)
);

const aTeam = {
  ...withMembers("grace"),
  excluded: [{ keys: [ada], kind: "team" }],
};

const waitFor =
  (ready: Effect.Effect<unknown>) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.andThen(ready, effect);

const createLongSearch = Effect.gen(function* () {
  const steps = yield* createSteps;
  const { begin, deletion, inProduction, saveFlag, together } = steps;

  const { hasBegun, startWatching, tracer } = yield* watchQueries(
    "louver_segment_revisions"
  );

  yield* together(saveFlag(true));

  yield* addOlder(inProduction, moreThanOneStep);

  yield* together(saveFlag(false));

  yield* addOlderMembers(steps.segmentInProduction, Arr.replicate(aTeam, 500));

  return {
    ...steps,
    searchAtEnd: <R>(happensBefore: Effect.Effect<void, never, R>) =>
      together(begin).pipe(
        Effect.andThen(happensBefore),
        Effect.andThen(startWatching),
        inSecondStep,
        Effect.map((session) => ({
          hasBegun,
          answer: step(
            "answer",
            [],
            deletion.pipe(
              Effect.provideService(CallerSession, session),
              Effect.provideService(Tracer.Tracer, tracer)
            )
          ),
          clean: step("clean", [], Effect.as(hasBegun, "Success")),
        }))
      ),
  };
});

const createFirstSearch = Effect.gen(function* () {
  const contextKeys = yield* ContextKeys;
  const steps = yield* createSteps;

  yield* addOlderMembers(steps.segmentInProduction, Arr.replicate(aTeam, 500));

  return {
    ...steps,
    search: watchQueries("louver_segment_revisions").pipe(
      Effect.tap(({ startWatching }) => startWatching),
      Effect.map(({ hasBegun, tracer }) => ({
        hasBegun,
        answer: Effect.provideService(
          contextKeys.search(unwanted),
          Tracer.Tracer,
          tracer
        ),
      }))
    ),
  };
});

onSqlite(WithAudit, (it) => {
  it.effect("a version that somebody saves between the steps stays", () =>
    Effect.gen(function* () {
      const {
        begin,
        deletion,
        saveSegment,
        segmentInProduction,
        strictly,
        together,
        trace,
      } = yield* createSteps;

      yield* together(saveSegment(true));

      yield* addOlderMembers(
        segmentInProduction,
        Arr.replicate(onlyAda, moreThanOneStep.length)
      );

      yield* together(saveSegment(false));

      const save = yield* inSecondStep(
        Effect.gen(function* () {
          yield* together(begin);

          yield* together(saveSegment(true));

          yield* together(saveSegment(false));
        })
      );

      const outcome = yield* Effect.provideService(
        deletion,
        CallerSession,
        save
      );

      yield* together(
        step("clean", [], Effect.succeed("Success")),
        step("answer", [], Effect.succeed(outcome))
      );

      const left = yield* columnsWith(ada);
      const second = yield* deletion;
      const leftAfterSecond = yield* columnsWith(ada);

      assert.deepStrictEqual(
        [outcome, left, second, leftAfterSecond],
        ["SavedAgain", ["louver_segment_revisions.config"], "Gone", []]
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/deleted-keys.spock", {
          ...strictly,
          model: "steps",
          requireActions: ["answer", "begin", "clean", "save"],
        })
      );
    })
  );

  it.effect("a key that moves during the last search is not gone", () =>
    Effect.gen(function* () {
      const {
        deleteSegment,
        saveFlag,
        saveSegment,
        searchAtEnd,
        strictly,
        together,
        trace,
      } = yield* createLongSearch;

      const { answer, clean, hasBegun } = yield* searchAtEnd(
        together(saveSegment(true))
      );

      const moved = yield* Deferred.make<undefined>();

      yield* together(
        clean,
        saveFlag(true).pipe(
          Effect.tap(Deferred.succeed(moved, undefined)),
          waitFor(hasBegun)
        ),
        waitFor(Deferred.await(moved))(deleteSegment),
        answer
      );

      yield* Effect.promise(() =>
        expect(trace).toConformTo("spec/deleted-keys.spock", {
          ...strictly,
          model: "steps",
          requireActions: ["answer", "begin", "clean", "remove", "save"],
        })
      );
    })
  );

  it.effect("it searches again if something else changes meanwhile", () =>
    Effect.gen(function* () {
      const { saveFlag, searchAtEnd } = yield* createLongSearch;
      const { answer, hasBegun } = yield* searchAtEnd(Effect.void);

      const [{ outcome }] = yield* Effect.all(
        [answer, waitFor(hasBegun)(saveFlag(false))],
        { concurrency: "unbounded" }
      );

      assert.strictEqual(outcome, "Gone");
    })
  );

  it.effect("it does not know if the key is gone while changes go on", () =>
    Effect.gen(function* () {
      const { saveFlag, searchAtEnd } = yield* createLongSearch;
      const { answer, hasBegun } = yield* searchAtEnd(Effect.void);

      const { outcome } = yield* Effect.raceFirst(
        answer,
        saveFlag(false).pipe(Effect.forever, waitFor(hasBegun))
      );

      assert.strictEqual(outcome, "SavedAgain");
    })
  );

  it.effect("a key that moves during a search is in its answer", () =>
    Effect.gen(function* () {
      const { deleteSegment, saveFlag, saveSegment, search } =
        yield* createFirstSearch;

      yield* saveSegment(true);

      const { answer, hasBegun } = yield* search;

      const [{ things }] = yield* Effect.all(
        [
          answer,
          saveFlag(true).pipe(Effect.andThen(deleteSegment), waitFor(hasBegun)),
        ],
        { concurrency: "unbounded" }
      );

      assert.deepStrictEqual(
        Arr.map(things, ({ inUse, type }) => [type, inUse.length]),
        [["flag", 1]]
      );
    })
  );

  it.effect("a search gives up while changes go on", () =>
    Effect.gen(function* () {
      const { saveFlag, search } = yield* createFirstSearch;
      const { answer, hasBegun } = yield* search;

      const outcome = yield* Effect.raceFirst(
        outcomeOf(answer),
        saveFlag(false).pipe(Effect.forever, waitFor(hasBegun))
      );

      assert.strictEqual(outcome, "PlacesChanged");
    })
  );
});
