import { presets as effectPresets } from "@effect/tsgo/oxlint-presets";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import landmines from "ultracite/oxlint/landmines";
import react from "ultracite/oxlint/react";
import typedJavascript from "ultracite/oxlint/typed-javascript";
import vitest from "ultracite/oxlint/vitest";
import type { UserConfig } from "vite-plus";

type Rules = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>;

export const ignorePatterns = [
  ...core.ignorePatterns,
  ".{agents,claude,codex,impeccable}",
  "skills-lock.json",
];

const magicNumbers = "no-magic-numbers";

const plugins = selectJsPlugins(["github", "react-doctor", "sonarjs", "tsdoc"]);
const withoutEffect = ["packages/{core,client,react}/**"];

const enableAll = (presets: readonly { readonly rules?: Rules }[]) =>
  Fn.pipe(
    presets,
    Arr.flatMap(({ rules }) => Record.toEntries(rules ?? {})),
    Record.fromEntries,
    Record.map((level) => (level === "off" ? "error" : level))
  ) satisfies Rules;

const disable = (reasons: Readonly<Record<string, readonly string[]>>) =>
  Record.fromIterableWith(Arr.flatten(Record.values(reasons)), (rule) => [
    rule,
    "off" as const,
  ]);

const everywhere = disable({
  "Asks for the opposite of another active rule": [
    "capitalized-comments",
    "import/exports-last",
    "import/group-exports",
    "import/no-named-export",
    "import/prefer-default-export",
    "init-declarations",
    "jsdoc/require-param-type",
    "jsdoc/require-returns-type",
    "no-undefined",
    "sonarjs/file-header",
    "sort-keys",
    "typescript/explicit-function-return-type",
    "typescript/explicit-module-boundary-types",
  ],
  "Fights the formatter": [
    "sonarjs/arrow-function-convention",
    "sort-imports",
    "unicorn/no-nested-ternary",
    "unicorn/number-literal-case",
  ],
  "Forbids syntax that this code uses on purpose": [
    "import/no-namespace",
    "import/no-relative-parent-imports",
    "no-ternary",
    "oxc/no-async-await",
    "oxc/no-optional-chaining",
    "oxc/no-rest-spread-properties",
    "sonarjs/no-wildcard-import",
  ],
  "Packages for other people have stricter rules for documentation": [
    "jsdoc/require-param",
    "jsdoc/require-returns",
  ],
  "Reports correct code": [
    "sonarjs/no-empty-test-file",
    "sonarjs/no-implicit-dependencies",
    "sonarjs/no-reference-error",
    "typescript/prefer-readonly-parameter-types",
  ],
  "Tests mirror the src folder": [
    "landmines/colocated-tests",
    "landmines/test-dir-only-cross-functional",
  ],
});

const inEffectCode = disable({
  "Asks for the opposite of the Effect documentation": [
    "effecttsgo/missing-pipeable-signature",
    "effecttsgo/new-schema-class",
    "effecttsgo/no-static-layer-on-service",
    "effecttsgo/prefer-barrel-import",
    "typescript/promise-function-async",
  ],
  "Mistakes Effect functions for methods of arrays and promises": [
    "github/array-foreach",
    "github/no-then",
    "promise/prefer-await-to-then",
    "unicorn/no-array-callback-reference",
    "unicorn/no-array-for-each",
    "unicorn/no-array-method-this-argument",
    "unicorn/no-array-sort",
    "unicorn/throw-new-error",
  ],
  "Forbids the modules for RPC, SQL and HTTP": [
    "effecttsgo/api-stability-leak",
    "effecttsgo/unstable-api-usage",
  ],
  "Forbids a value that SQL and JSON have": ["unicorn/no-null"],
});

const inTests = disable({
  "Asks for the opposite of another active rule": [
    "vitest/no-importing-vitest-globals",
    "vitest/prefer-to-be-falsy",
    "vitest/prefer-to-be-truthy",
  ],
  "Asks for the opposite of the Effect documentation": [
    "effecttsgo/strict-effect-provide",
    "effecttsgo/yield-in-call-argument",
  ],
  "Counts lines and values that make a test clear": [
    "max-lines-per-function",
    "max-statements",
    magicNumbers,
    "vitest/prefer-expect-assertions",
    "vitest/require-test-timeout",
  ],
  "Knows only the test functions of Vitest": [
    "sonarjs/no-empty-test-file",
    "vitest/require-hook",
  ],
  "Protects code that runs for users": [
    "github/unescaped-html-literal",
    "import/no-nodejs-modules",
    "node/no-top-level-await",
    "unicorn/no-null",
  ],
});

const restrictedImports = (message: string, regex: string) =>
  ({
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { message, regex },
          {
            message:
              "Import other packages by name: @louver/<package>/<export>.",
            regex: String.raw`^(?:\.\./)+(?:[a-z]+/)?[a-z]+/(?:src|test|dist)/`,
          },
        ],
      },
    ],
  }) satisfies Rules;

const effectTests = {
  additionalTestBlockFunctions: ["it.effect", "it.live", "it.effect.prop"],
};

export const lint: NonNullable<UserConfig["lint"]> = {
  ignorePatterns,
  env: core.env,
  extends: [core, typedJavascript, vitest, plugins, antiSlop, landmines],
  jsPlugins: [
    { name: "github", specifier: "eslint-plugin-github" },
    { name: "jsdoc-js", specifier: "eslint-plugin-jsdoc" },
    { name: "react-doctor", specifier: "oxlint-plugin-react-doctor" },
    { name: "sonarjs", specifier: "eslint-plugin-sonarjs" },
    { name: "tsdoc", specifier: "eslint-plugin-tsdoc" },
    { name: "landmines", specifier: "@interfere/landmines" },
    { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
  ],
  options: { denyWarnings: true, typeAware: true, typeCheck: true },
  settings: jsPluginSettings,
  overrides: [
    {
      excludeFiles: withoutEffect,
      files: ["{apps,infra,packages,test}/**", "*.config.ts"],
      plugins: ["effecttsgo"],
      rules: {
        ...enableAll(Record.values(effectPresets)),
        "effecttsgo/prefer-schema-over-json": "error",
        ...restrictedImports(
          "Effect has it: use Schema, Array, Record, Struct and the other modules of effect.",
          "^(?:zod|es-toolkit|lodash|lodash-es|ramda|remeda|radash|yup|valibot|superstruct|io-ts|fp-ts)(?:/|$)"
        ),
        "anti-slop/no-runtime-typeof": ["error", { allowInTypeGuards: false }],
        ...inEffectCode,
      },
    },
    {
      files: ["packages/{client,louver,mcp,react}/src/**"],
      plugins: ["effecttsgo"],
      rules: {
        ...enableAll(selectJsPlugins(["jsdoc-js", "tsdoc"]).overrides),
        "effecttsgo/api-stability-leak": "error",
        "jsdoc/check-tag-names": ["error", { definedTags: ["stability"] }],
      },
    },
    {
      files: withoutEffect,
      rules: restrictedImports(
        "Browser apps install this package without Effect. Keep Effect in the packages that need it.",
        "^(?:effect|@effect/[^/]+)(?:/|$)"
      ),
    },
    {
      files: ["packages/react/**"],
      plugins: react.plugins,
      rules: {
        ...enableAll([react]),
        "react/require-render-return": "error",
        "react/function-component-definition": [
          "error",
          { namedComponents: "arrow-function" },
        ],
        "react/jsx-filename-extension": ["error", { extensions: [".tsx"] }],
        "react/react-in-jsx-scope": "off",
      },
    },
    {
      files: ["packages/react/test/**"],
      plugins: react.plugins,
      rules: disable({
        "A test renders each component once": [
          "react-perf/jsx-no-new-array-as-prop",
          "react-perf/jsx-no-new-object-as-prop",
          "react/jsx-props-no-spreading",
          "react/no-multi-comp",
        ],
      }),
    },
    {
      files: ["packages/core/src/evaluate/bucket.ts"],
      rules: disable({
        "Murmur3 has fixed constants": ["no-bitwise", magicNumbers],
      }),
    },
    {
      files: ["packages/contracts/**"],
      rules: { "max-classes-per-file": ["error", 2] },
    },
    {
      files: [
        "**/*.config.ts",
        "apps/worker/src/index.ts",
        "infra/**/*.run.ts",
      ],
      rules: disable({
        "Tools read them": ["import/no-default-export", magicNumbers],
      }),
    },
    {
      files: ["**/test/**"],
      plugins: ["effecttsgo", "vitest"],
      rules: {
        ...enableAll(vitest.overrides),
        "vitest/expect-expect": ["error", effectTests],
        "vitest/no-standalone-expect": ["error", effectTests],
        "vitest/prefer-lowercase-title": ["error", { ignore: ["describe"] }],
        "vitest/valid-title": ["error", { ignoreTypeOfDescribeName: true }],
        ...inTests,
      },
    },
  ],
  rules: {
    ...enableAll([core, plugins, antiSlop, landmines]),
    "func-names": ["error", "always", { generators: "never" }],
    "github/filenames-match-regex": [
      "error",
      String.raw`^[a-z0-9-]+(?:\.(?:integration\.test|[a-z0-9-]+))?$`,
    ],
    "id-length": ["error", { checkGeneric: false, exceptions: ["_"] }],
    "import/max-dependencies": ["error", { max: 25 }],
    "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
    "landmines/no-comments": ["error", { allow: ["SAFETY"] }],
    "max-lines": ["error", { max: 300, skipBlankLines: true }],
    "max-lines-per-function": ["error", 200],
    "max-statements": ["error", 15],
    "new-cap": ["error", { capIsNew: false }],
    [magicNumbers]: ["error", { ignore: [-1, 0, 1], ignoreTypeIndexes: true }],
    "no-underscore-dangle": ["error", { allow: ["_tag"] }],
    "no-useless-assignment": "error",
    "promise/no-return-in-finally": "error",
    "typescript/consistent-type-assertions": [
      "error",
      { assertionStyle: "never" },
    ],
    "typescript/explicit-member-accessibility": [
      "error",
      { accessibility: "no-public" },
    ],
    "typescript/no-unnecessary-condition": "error",
    "typescript/no-unnecessary-type-assertion": [
      "error",
      { checkLiteralConstAssertions: true },
    ],
    "typescript/prefer-optional-chain": "error",
    "typescript/strict-boolean-expressions": [
      "error",
      { allowNumber: false, allowString: false },
    ],
    "unicorn/max-nested-calls": ["error", { max: 6 }],
    "unicorn/no-useless-iterator-to-array": "error",
    "vite-plus/prefer-vite-plus-imports": "error",
    ...everywhere,
  },
};
