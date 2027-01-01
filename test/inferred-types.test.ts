import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, layer } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { repositoryRoot, writeProject } from "#test/setup/fixture-project.ts";
import { packPackages } from "#test/setup/packed-packages.ts";

const js = `
import { Flag, createClient, createLouver } from "@louver/js";
import type { InvalidChangeError } from "@louver/js/errors";

export const louver = createLouver({
  database: {
    load: () => Promise.resolve(undefined),
    save: () => Promise.resolve(true),
  },
});`;

const effect = `
import { Flag, Louver } from "@louver/effect";
import type { InvalidChange } from "@louver/effect/errors";
import * as Effect from "effect/Effect";

export class Flags extends Louver.Service<Flags>()("app/Flags") {
  static readonly live = Flags.layer({
    database: { load: Effect.void, save: () => Effect.succeed(true) },
  });
}

declare const changes: Effect.Success<typeof Flags.Changes>;
declare const flags: Effect.Success<typeof Flags>;`;

const settings =
  '{ "compilerOptions": { "declaration": true, "module": "nodenext", "noEmit": true, "strict": true } }';

const helpers = (name: string) => `
import type { AttributeCondition, Condition, Person, Rule, SavedFlag, SavedSegment } from "${name}";

export const newCheckout = Flag.boolean("new-checkout");
export const letBrowsersRead = (flag: SavedFlag) => ({ ...flag, clientSide: true });
export const copyOf = (segment: SavedSegment) => ({ ...segment, name: "Copy" });
export const roleOf = (person: Person) => person.role;
export const conditionsOf = (rule: Rule) => rule.conditions;
export const opposite = (condition: AttributeCondition) => ({ ...condition, negate: !condition.negate });
export const segmentsIn = (all: readonly Condition[]) => all.filter((one) => one.type === "segment");
export const operatorOf = (condition: AttributeCondition) => condition.test.operator;`;

class Installed extends Context.Service<Installed, string>()(
  "louver-monorepo/test/inferred-types.test/Installed"
) {
  static readonly layer = Layer.effect(
    Installed,
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* repositoryRoot;

      const project = yield* writeProject({
        "package.json": '{ "type": "module" }',
        "tsconfig.json": settings,
      });

      const modules = path.join(project, "node_modules");

      yield* packPackages(path.join(modules, "@louver"), ["js", "effect"]);

      yield* files.symlink(
        path.join(root, "node_modules/effect"),
        path.join(modules, "effect")
      );

      return project;
    })
  );
}

layer(Installed.layer.pipe(Layer.provideMerge(NodeServices.layer)))(
  "An app that publishes its own types",
  (it) => {
    it.effect.each([
      {
        code: `${js}
export const reader = { ...louver };
export const editor = louver.as({ id: "1", role: "admin" });
export const functions = { ...editor };
export const client = createClient({ sdkKey: "", url: "" });
export const problemsOf = (error: InvalidChangeError) => error.problems;
${helpers("@louver/js")}`,
        name: "@louver/js",
      },
      {
        code: `${effect}
export const changer = { ...changes };
export const reader = { ...flags };
export const layers = { Changes: Flags.Changes, layer: Flags.layer, layerTest: Flags.layerTest, withContext: Flags.withContext };
export const editor = changes.as({ id: "1", role: "admin" });
export const functions = { ...editor };
export const problemsOf = (error: InvalidChange) => error.problems;
${helpers("@louver/effect")}`,
        name: "@louver/effect",
      },
    ])("can export what it makes with $name", ({ code }) =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const project = yield* Installed;
        const root = yield* repositoryRoot;

        yield* files.writeFileString(path.join(project, "app.ts"), code);

        const problems = yield* spawner.string(
          ChildProcess.make(
            path.join(root, "node_modules/.bin/effect-tsgo"),
            ["tsc"],
            { cwd: project }
          ),
          { includeStderr: true }
        );

        assert.strictEqual(problems, "");
      })
    );
  }
);
