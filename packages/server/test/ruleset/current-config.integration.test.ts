import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { layerFromFile } from "@louver/db/node";
import { executeInFile } from "@louver/db/test-sqlite";
import { Flags } from "@louver/server/flags";
import { Rulesets } from "@louver/server/rulesets";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Str from "effect/String";

import { createShop, serving } from "../setup/shop.ts";
import { statementsOf } from "../setup/trace.ts";
import { Watching, watchedLists } from "../setup/watched-lists.ts";

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ detail: Schema.String }))
);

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

  yield* flags.saveConfig({
    ...inProduction,
    config: serving("beta"),
    expectedRevision: 0,
  });

  yield* Queue.take(rules);

  yield* watchedLists(projectId);
}).pipe(Effect.scoped, Effect.provide(Watching));

it.live(
  "SQLite reads no old revisions for the lists and the rules of a project",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped();
      const file = path.join(directory, "louver.db");

      const statements = yield* Effect.provide(
        statementsOf(readEverything),
        layerFromFile(file)
      );

      const plans = yield* Effect.forEach(
        Arr.filter(statements, Str.startsWith("select")),
        (statement) =>
          Effect.flatMap(
            executeInFile(file, `EXPLAIN QUERY PLAN ${statement}`),
            decodePlan
          ),
        { concurrency: 1 }
      );

      const readsOfRevisions = Arr.filter(
        Arr.map(Arr.flatten(plans), ({ detail }) =>
          Str.replace(detail, " LEFT-JOIN", "")
        ),
        Str.includes("_revisions")
      );

      assert.deepStrictEqual(Arr.dedupe(readsOfRevisions), [
        oneRevisionOf("flag"),
        oneRevisionOf("segment"),
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
);
