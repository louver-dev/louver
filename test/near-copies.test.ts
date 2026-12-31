import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { repositoryRoot } from "#test/setup/fixture-project.ts";

const ReportSchema = Schema.Struct({
  near_clone_groups: Schema.Array(
    Schema.Struct({
      instances: Schema.Array(
        Schema.Struct({ file: Schema.String, start_line: Schema.Int })
      ),
    })
  ),
});

layer(NodeServices.layer)("Functions", (it) => {
  it.effect("are no copies of each other with small changes", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const root = yield* repositoryRoot;

      const report = yield* spawner
        .string(
          ChildProcess.make(
            path.join(root, "node_modules/.bin/fallow"),
            [
              "duplication",
              "--mode",
              "exact",
              "--near",
              "--format",
              "json",
              "--no-cache",
              "--quiet",
            ],
            { cwd: root }
          )
        )
        .pipe(
          Effect.flatMap(
            Schema.decodeEffect(Schema.fromJsonString(ReportSchema))
          )
        );

      const copies = Arr.map(report.near_clone_groups, ({ instances }) =>
        Arr.map(instances, ({ file, start_line }) => `${file}:${start_line}`)
      );

      assert.deepStrictEqual(copies, []);
    })
  );
});
