import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { createShop, serveFirst } from "#test/setup/shop.ts";
import { withPlans } from "#test/setup/sqlite-plans.ts";
import { statementsOf } from "#test/setup/trace.ts";
import { Watching, watchedLists } from "#test/setup/watched-lists.ts";

const oneRevisionOf = (kind: string) =>
  `SEARCH louver_${kind}_revisions USING INDEX sqlite_autoindex_louver_${kind}_revisions_1 (${kind}_id=? AND environment_id=? AND revision=?)`;

const readEverything = Effect.gen(function* () {
  const flags = yield* Flags;
  const segments = yield* Segments;
  const { changes } = yield* Rulesets;
  const { inProduction, projectId } = yield* createShop;

  yield* flags.overview(projectId);

  yield* flags.page({ projectId });

  yield* segments.overview(projectId);

  yield* watchedLists(projectId);

  const rules = yield* Stream.toQueue(changes(inProduction.environmentId), {
    capacity: "unbounded",
  });

  yield* Queue.take(rules);

  yield* serveFirst(inProduction, "beta");

  yield* Queue.take(rules);

  yield* watchedLists(projectId);
}).pipe(Effect.scoped, Effect.provide(Watching));

it.live(
  "SQLite reads no old revisions for the lists and the rules of a project",
  () =>
    Effect.gen(function* () {
      const queries = yield* readEverything.pipe(
        statementsOf,
        Effect.map(Arr.filter(Str.startsWith("select"))),
        Effect.map(Arr.map((statement) => ({ statement }))),
        withPlans
      );

      const readsOfRevisions = Arr.filter(
        Arr.map(
          Arr.flatMap(queries, ({ plan }) => plan),
          (step) => Str.replace(step, " LEFT-JOIN", "")
        ),
        Str.includes("_revisions")
      );

      assert.deepStrictEqual(Arr.dedupe(readsOfRevisions), [
        oneRevisionOf("flag"),
        oneRevisionOf("segment"),
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
);
