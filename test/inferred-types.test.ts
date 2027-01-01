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
import type { AttributeCondition, ChangeRecord, Condition, Descriptions, FlagDatabase, Louver, Person, Rule, SavedFlag, SavedSegment, StandardSchema, WrittenEntry } from "@louver/js";
import type { InvalidChangeError } from "@louver/js/errors";

export const louver = createLouver({
  database: {
    load: () => Promise.resolve(undefined),
    save: () => Promise.resolve(true),
  },
});`;

const effectModules = `
import * as Flag from "@louver/effect/Flag";
import * as Louver from "@louver/effect/Louver";
import type * as LouverError from "@louver/effect/LouverError";`;

const effectIndex = `
import { Flag, Louver } from "@louver/effect";
import type { LouverError } from "@louver/effect";`;

const effect = `
import * as Effect from "effect/Effect";

export class Flags extends Louver.Service<Flags>()("app/Flags") {
  static readonly live = Flags.layer({
    database: { load: Effect.void, save: () => Effect.succeed(true) },
  });
}

declare const changes: Effect.Success<typeof Flags.Changes>;
declare const flags: Effect.Success<typeof Flags>;

export const changer = { ...changes };
export const reader = { ...flags };
export const layers = { Changes: Flags.Changes, layer: Flags.layer, layerTest: Flags.layerTest, withContext: Flags.withContext };
export const editor = changes.as({ id: "1", role: "admin" });
export const functions = { ...editor };
export const problemsOf = (error: LouverError.InvalidChange) => error.problems;
export const copyOfDatabase = (database: Louver.Database<never, never, never, never>) => ({ ...database });
export const editorOf = <Described extends Louver.Descriptions>({ as }: Louver.FlagChanges<Described>) => as({ id: "1", role: "admin" });`;

const react = `
import { Flag, FlagsProvider, TestFlagsProvider, useFlag } from "@louver/react";
import type { AttributeValue, FlagDefinition, ServedFlags, StandardResult, StandardSchema, WrittenEntry } from "@louver/react";
import type { ComponentProps, ReactNode } from "react";

declare const schema: StandardSchema<string>;

export const newCheckout = Flag.boolean("new-checkout");
export const color = Flag.oneOf("color", { default: "red", values: ["red", "blue"] });
export const theme = Flag.make("theme", { default: "light", schema });
export const isValid = (result: StandardResult<string>) => result.issues === undefined;
export const firstOf = (value: AttributeValue) => (typeof value === "object" ? value[0] : value);
export const validated = schema["~standard"].validate("");
export const planOf = (user: WrittenEntry) => user["plan"];
export const TestProvider = TestFlagsProvider;
export const useLook = () => ({ color: useFlag(color), isNew: useFlag(newCheckout) });
export const useValue = <Value,>(flag: FlagDefinition<Value>) => ({ key: flag.key, value: useFlag(flag) });
export const isLoaded = (initial: ServedFlags) => newCheckout.key in initial.flags;
export const firstValues = (props: ComponentProps<typeof FlagsProvider>) => props.initial;
export const withReconnect = (props: ComponentProps<typeof FlagsProvider>) => ({ ...props, url: "" });

export const AppFlags = ({ children }: { readonly children: ReactNode }) => (
  <FlagsProvider context={{ user: { key: "1", plan: "pro" } }} sdkKey="" url="">{children}</FlagsProvider>
);

export const AllNew = ({ children }: { readonly children: ReactNode }) => (
  <TestFlagsProvider values={[[newCheckout, true]]}>{children}</TestFlagsProvider>
);`;

const settings =
  '{ "compilerOptions": { "declaration": true, "jsx": "react-jsx", "module": "nodenext", "noEmit": true, "strict": true } }';

const helpers = (types: string) => `
export const newCheckout = Flag.boolean("new-checkout");
export const letBrowsersRead = (flag: ${types}SavedFlag) => ({ ...flag, clientSide: true });
export const copyOf = (segment: ${types}SavedSegment) => ({ ...segment, name: "Copy" });
export const roleOf = (person: ${types}Person) => person.role;
export const conditionsOf = (rule: ${types}Rule) => rule.conditions;
export const opposite = (condition: ${types}AttributeCondition) => ({ ...condition, negate: !condition.negate });
export const segmentsIn = (all: readonly ${types}Condition[]) => all.filter((one) => one.type === "segment");
export const authorOf = (change: ${types}ChangeRecord) => change.by;
export const attributesOf = (all: ${types}Descriptions) => all["user"];
export const plansOf = (all: ${types}Descriptions) => all["user"]?.["plan"];
export const planOf = (user: ${types}WrittenEntry) => user["plan"];
export const operatorOf = (condition: ${types}AttributeCondition) => condition.test.operator;`;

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

      yield* packPackages(path.join(modules, "@louver"), [
        "js",
        "effect",
        "react",
      ]);

      yield* files.symlink(
        path.join(root, "node_modules/effect"),
        path.join(modules, "effect")
      );

      yield* Effect.forEach(
        ["@types", "react"],
        (name) =>
          files.symlink(
            path.join(root, "packages/react/node_modules", name),
            path.join(modules, name)
          ),
        { concurrency: 1, discard: true }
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
export const validate = (schema: StandardSchema<string>) => schema["~standard"].validate("");
export const copyOfDatabase = (database: FlagDatabase<string>) => ({ ...database });
export const editorOf = <Described extends Descriptions>({ as }: Louver<Described>) => as({ id: "1", role: "admin" });
${helpers("")}`,
        name: "@louver/js",
      },
      {
        code: `${effectModules}${effect}${helpers("Louver.")}`,
        name: "@louver/effect/Louver",
      },
      {
        code: `${effectIndex}${effect}${helpers("Louver.")}`,
        name: "@louver/effect",
      },
      { code: react, name: "@louver/react" },
    ])("can export what it makes with $name", ({ code }) =>
      Effect.gen(function* () {
        const files = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const project = yield* Installed;
        const root = yield* repositoryRoot;

        yield* files.writeFileString(path.join(project, "app.tsx"), code);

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
