import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Schema from "effect/Schema";

import { repositoryRoot, writeProject } from "./setup/fixture-project.ts";
import { dataFixtures } from "./setup/semguard/data.ts";
import { effectFixtures } from "./setup/semguard/effect.ts";

interface RuleFixture {
  readonly files: Readonly<Record<string, string>>;
  readonly findings: readonly string[];
}

const fixtures = {
  ...dataFixtures,
  ...effectFixtures,
} satisfies Record<string, RuleFixture>;

const ReportSchema = Schema.Struct({
  rules: Schema.Array(Schema.Struct({ name: Schema.String })),
  violations: Schema.Array(
    Schema.Struct({
      file: Schema.String,
      line: Schema.Int,
      rule: Schema.String,
    })
  ),
});

const checkFixtures = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const root = yield* repositoryRoot;

  const files = Object.fromEntries(
    Object.values(fixtures).flatMap((fixture) => Object.entries(fixture.files))
  );

  const project = yield* writeProject({
    ...files,
    "semguard.toml": `[project]\nlanguages = ["typescript"]\n\n[rules]\npacks = []\n`,
  });

  yield* fs.copy(path.join(root, ".semguard"), path.join(project, ".semguard"));

  const output = yield* spawner.string(
    ChildProcess.make(path.join(root, "node_modules/.bin/semguard"), [
      "check",
      "--root",
      project,
      "--no-server",
      "--no-cache",
      "--format",
      "json",
    ])
  );

  return yield* Schema.decodeEffect(Schema.fromJsonString(ReportSchema))(
    output
  );
}).pipe(Effect.scoped);

class Report extends Context.Service<Report>()(
  "louver-monorepo/test/semguard.test/Report",
  {
    make: checkFixtures,
  }
) {
  static readonly layer = Layer.effect(this, this.make).pipe(
    Layer.provide(NodeServices.layer)
  );
}

const byText = (left: string, right: string) => left.localeCompare(right);

layer(Report.layer)("project semguard rules", (it) => {
  it.effect("each have a fixture", () =>
    Effect.gen(function* () {
      const { rules } = yield* Report;

      assert.deepStrictEqual(
        rules.map(({ name }) => name).toSorted(byText),
        Object.keys(fixtures).toSorted(byText)
      );
    })
  );

  it.effect.each(Object.entries(fixtures))(
    "%s finds its violations and accepts the allowed cases",
    ([rule, { findings }]) =>
      Effect.gen(function* () {
        const { violations } = yield* Report;

        const found = violations
          .filter((violation) => violation.rule === rule)
          .map(({ file, line }) => `${file}:${line}`);

        assert.deepStrictEqual(
          found.toSorted(byText),
          findings.toSorted(byText)
        );
      })
  );
});
