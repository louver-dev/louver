import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fn from "effect/Function";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";

import { repositoryRoot, writeProject } from "#test/setup/fixture-project.ts";
import { dataFixtures } from "#test/setup/semguard/data.ts";
import { effectFixtures } from "#test/setup/semguard/effect.ts";
import { uiFixtures } from "#test/setup/semguard/ui.ts";

interface RuleFixture {
  readonly files: Readonly<Record<string, string>>;
  readonly findings: readonly string[];
}

const fixtures = {
  ...dataFixtures,
  ...effectFixtures,
  ...uiFixtures,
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

  const files = Fn.pipe(
    fixtures,
    Record.values,
    Arr.flatMap((fixture) => Record.toEntries<string, string>(fixture.files)),
    Record.fromEntries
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

layer(Report.layer)("project semguard rules", (it) => {
  it.effect("each have a fixture", () =>
    Effect.gen(function* () {
      const { rules } = yield* Report;

      assert.deepStrictEqual(
        Arr.sort(
          Arr.map(rules, ({ name }) => name),
          Order.String
        ),
        Arr.sort(Record.keys(fixtures), Order.String)
      );
    })
  );

  it.effect.each(Record.toEntries(fixtures))(
    "%s finds its violations and accepts the allowed cases",
    ([rule, { findings }]) =>
      Effect.gen(function* () {
        const { violations } = yield* Report;

        const found = Fn.pipe(
          violations,
          Arr.filter((violation) => violation.rule === rule),
          Arr.map(({ file, line }) => `${file}:${line}`)
        );

        assert.deepStrictEqual(
          Arr.sort(found, Order.String),
          Arr.sort(findings, Order.String)
        );
      })
  );
});
