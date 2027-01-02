import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";
import * as Tracer from "effect/Tracer";

import { ContextKeys } from "#server/context-key/context-keys.ts";
import { deleteAda, onlyAda, unwanted, withAda } from "#test/setup/ada.ts";
import {
  createTesters,
  outcomeOf,
  serving,
  withMembers,
} from "#test/setup/shop.ts";
import { recordSteps, step } from "#test/setup/trace.ts";

const observe = Effect.gen(function* () {
  const contextKeys = yield* ContextKeys;
  const { things } = yield* contextKeys.search(unwanted);

  const isNow = (type: "flag" | "segment") =>
    Arr.some(things, (thing) => thing.type === type && thing.inUse.length > 0);

  const isOlder = (type: "flag" | "segment") =>
    Arr.some(things, (thing) => thing.type === type && thing.olderVersions > 0);

  return {
    now: { one: isNow("flag"), other: isNow("segment") },
    older: { one: isOlder("flag"), other: isOlder("segment") },
  };
}).pipe(Effect.orDie);

const saveStep =
  <E extends { readonly _tag: string }, E2 extends { readonly _tag: string }>(
    thing: "one" | "other",
    current: Effect.Effect<{ readonly revision: number }, E>,
    save: (
      hasKey: boolean,
      expectedRevision: number
    ) => Effect.Effect<unknown, E2>
  ) =>
  (hasKey: boolean) =>
    step(
      "save",
      [thing, hasKey],
      current.pipe(
        Effect.flatMap(({ revision }) => save(hasKey, revision)),
        outcomeOf
      )
    );

/** A shop, and the steps of `spec/deleted-keys.spock` for its flag `one` and its segment `other`. */
export const createSteps = Effect.gen(function* () {
  const flags = yield* Flags;
  const segments = yield* Segments;
  const shop = yield* createTesters;
  const { inProduction, projectId, segment, segmentInProduction } = shop;
  const recorded = yield* recordSteps(observe);

  const saveFlag = saveStep(
    "one",
    flags.getConfig(inProduction),
    (hasKey, expectedRevision) =>
      flags.saveConfig({
        ...inProduction,
        expectedRevision,
        config: hasKey ? withAda : serving("on"),
      })
  );

  const saveSegment = saveStep(
    "other",
    segments.getConfig(segmentInProduction),
    (hasKey, expectedRevision) =>
      segments.saveConfig({
        ...segmentInProduction,
        expectedRevision,
        config: hasKey ? onlyAda : withMembers("grace"),
      })
  );

  return {
    ...recorded,
    inProduction,
    begin: step("begin", [], Effect.succeed("Success")),
    deleteSegment: step(
      "remove",
      ["other"],
      outcomeOf(segments.delete({ projectId, segmentId: segment.id }))
    ),
    deletion: Effect.map(deleteAda, ({ isGone }) =>
      isGone ? "Gone" : "SavedAgain"
    ),
    saveFlag,
    saveSegment,
    segmentInProduction,
  };
});

/** Tells when the first query for a table begins, after `startWatching`. */
export const watchQueries = Effect.fnUntraced(function* (table: string) {
  const begun = yield* Deferred.make<undefined>();
  const isWatching = yield* Ref.make(false);

  class Span extends Tracer.NativeSpan {
    override attribute(...given: Parameters<Tracer.Span["attribute"]>) {
      super.attribute(...given);

      const query = String(this.attributes.get("db.query.text"));

      if (Ref.getUnsafe(isWatching) && Str.includes(table)(query)) {
        Deferred.doneUnsafe(begun, Exit.succeed(undefined));
      }
    }
  }

  return {
    hasBegun: Deferred.await(begun),
    startWatching: Ref.set(isWatching, true),
    tracer: Tracer.make({ span: (options) => new Span(options) }),
  };
});
