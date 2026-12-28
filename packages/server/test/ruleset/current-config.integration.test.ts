import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { layerFromFile } from "@louver/db/node";
import { executeInFile } from "@louver/db/test-sqlite";
import { Flags } from "@louver/server/flags";
import { Segments } from "@louver/server/segments";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { Services, createProject } from "../setup/shop.ts";
import { statementsOf } from "../setup/trace.ts";

const decodePlan = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ detail: Schema.String }))
);

const oneRevisionOf = (kind: string) =>
  `SEARCH louver_${kind}_revisions USING INDEX sqlite_autoindex_louver_${kind}_revisions_1 (${kind}_id=? AND environment_id=? AND revision=?)`;

const overviewStatements = Effect.gen(function* () {
  const flags = yield* Flags;
  const segments = yield* Segments;
  const { id } = yield* createProject;

  return yield* flags
    .overview(id)
    .pipe(Effect.andThen(segments.overview(id)), statementsOf);
}).pipe(Effect.provide(Services));

it.live("SQLite reads no old revisions for the overviews of a project", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = yield* fs.makeTempDirectoryScoped();
    const file = path.join(directory, "louver.db");

    const statements = yield* Effect.provide(
      overviewStatements,
      layerFromFile(file)
    );

    const plans = yield* Effect.forEach(
      statements,
      (statement) =>
        Effect.flatMap(
          executeInFile(file, `EXPLAIN QUERY PLAN ${statement}`),
          decodePlan
        ),
      { concurrency: 1 }
    );

    const readsOfRevisions = Arr.filter(
      Arr.map(Arr.flatten(plans), ({ detail }) => detail),
      Str.includes("_revisions")
    );

    assert.deepStrictEqual(readsOfRevisions, [
      oneRevisionOf("flag"),
      oneRevisionOf("segment"),
      oneRevisionOf("flag"),
    ]);
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer))
);
