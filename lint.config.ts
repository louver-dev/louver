import {
  effectNative,
  strict as effectStrict,
} from "@effect/tsgo/oxlint-presets";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import landmines from "ultracite/oxlint/landmines";
import react from "ultracite/oxlint/react";
import typedJavascript from "ultracite/oxlint/typed-javascript";
import vitest from "ultracite/oxlint/vitest";
import type { UserConfig } from "vite-plus";

export const ignorePatterns = [
  ...core.ignorePatterns,
  ".agents",
  ".claude",
  ".codex",
  ".impeccable",
  "skills-lock.json",
];

const withoutEffect = ["packages/{core,client,react}/**"];

const otherPackages = {
  message: "Import other packages by name: @louver/<package>/<export>.",
  regex: String.raw`^(?:\.\./)+(?:[a-z]+/)?[a-z]+/(?:src|test|dist)/`,
};

const effectTests = {
  additionalTestBlockFunctions: ["it.effect", "it.live", "it.effect.prop"],
};

export const lint: NonNullable<UserConfig["lint"]> = {
  ignorePatterns,
  env: core.env,
  extends: [
    core,
    typedJavascript,
    vitest,
    selectJsPlugins(["github", "react-doctor", "sonarjs", "tsdoc"]),
    antiSlop,
    landmines,
  ],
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
        ...effectStrict.rules,
        ...effectNative.rules,
        "anti-slop/no-runtime-typeof": ["error", { allowInTypeGuards: false }],
        "effecttsgo/any-unknown-in-error-context": "error",
        "effecttsgo/deterministic-keys": "error",
        "effecttsgo/effect-do-notation": "error",
        "effecttsgo/effect-try-without-catch": "error",
        "effecttsgo/for-loop-push-to-for-each": "error",
        "effecttsgo/map-map-error-to-map-both": "error",
        "effecttsgo/missing-concurrency-option": "error",
        "effecttsgo/missing-effect-service-dependency": "error",
        "effecttsgo/nested-effect-gen-yield": "error",
        "effecttsgo/prefer-effect-array": "off",
        "effecttsgo/prefer-effect-record": "off",
        "effecttsgo/prefer-effect-string": "off",
        "effecttsgo/prefer-namespace-import": "error",
        "effecttsgo/prefer-schema-tagged-error": "error",
        "effecttsgo/prefer-schema-type-property": "error",
        "effecttsgo/provide-merge-all-to-array": "error",
        "effecttsgo/schema-union-of-literals": "error",
        "effecttsgo/service-not-as-class": "error",
        "effecttsgo/sql-tagged-row-type-to-sql-schema": "error",
        "effecttsgo/strict-effect-provide": "error",
        "effecttsgo/type-union-to-schema-union": "error",
        "effecttsgo/unsafe-effect-type-assertion": "error",
        "effecttsgo/unstable-api-usage": "off",
        "github/array-foreach": "off",
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              otherPackages,
              {
                message:
                  "Effect has it: use Schema, Array, Record, Struct and the other modules of effect.",
                regex:
                  "^(?:zod|es-toolkit|lodash|lodash-es|ramda|remeda|radash|yup|valibot|superstruct|io-ts|fp-ts)(?:/|$)",
              },
            ],
          },
        ],
        "typescript/promise-function-async": "off",
        "unicorn/no-array-for-each": "off",
        "unicorn/no-array-method-this-argument": "off",
        "unicorn/throw-new-error": "off",
      },
    },
    {
      files: ["packages/{client,louver,mcp,react}/src/**"],
      rules:
        selectJsPlugins(["jsdoc-js", "tsdoc"]).overrides.at(-1)?.rules ?? {},
    },
    {
      files: ["packages/{louver,mcp}/src/**"],
      plugins: ["effecttsgo"],
      rules: {
        "effecttsgo/api-stability-leak": "error",
        "jsdoc/check-tag-names": ["error", { definedTags: ["stability"] }],
      },
    },
    {
      files: withoutEffect,
      rules: {
        "no-console": "error",
        "promise/prefer-await-to-then": "error",
        "unicorn/no-array-callback-reference": "error",
        "import/no-nodejs-modules": "error",
        "no-restricted-imports": [
          "error",
          {
            patterns: [
              otherPackages,
              {
                message:
                  "Browser apps install this package without Effect. Keep Effect in the packages that need it.",
                regex: "^(?:effect|@effect/[^/]+)(?:/|$)",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/react/**"],
      plugins: react.plugins,
      rules: {
        ...react.rules,
        "react/forward-ref-uses-ref": "error",
        "react/no-array-index-key": "error",
        "react/no-unknown-property": "error",
      },
    },
    {
      files: ["packages/core/src/evaluate/bucket.ts"],
      rules: { "no-bitwise": "off" },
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
      rules: { "import/no-default-export": "off" },
    },
    {
      files: ["**/test/**"],
      plugins: ["effecttsgo", "vitest"],
      rules: {
        "effecttsgo/strict-effect-provide": "off",
        "import/no-nodejs-modules": "off",
        "no-empty-function": "error",
        "sonarjs/no-empty-test-file": "off",
        "vitest/expect-expect": ["error", effectTests],
        "vitest/no-conditional-in-test": "error",
        "vitest/no-standalone-expect": ["error", effectTests],
        "vitest/prefer-strict-boolean-matchers": "error",
        "vitest/prefer-to-be-falsy": "off",
        "vitest/prefer-to-be-truthy": "off",
        "vitest/valid-title": ["error", { ignoreTypeOfDescribeName: true }],
      },
    },
  ],
  rules: {
    "func-names": ["error", "always", { generators: "never" }],
    "github/filenames-match-regex": [
      "error",
      String.raw`^[a-z0-9-]+(?:\.(?:integration\.test|[a-z0-9-]+))?$`,
    ],
    "import/no-commonjs": "error",
    "import/no-default-export": "error",
    "import/no-dynamic-require": "error",
    "import/no-unassigned-import": ["error", { allow: ["**/*.css"] }],
    "jsdoc/no-bad-blocks": "error",
    "landmines/colocated-tests": "off",
    "landmines/max-exports-per-module": "error",
    "landmines/max-files-per-directory": "error",
    "landmines/no-comments": ["error", { allow: ["SAFETY"] }],
    "landmines/no-github-scripts": "error",
    "landmines/no-inline-hex-encoding": "error",
    "landmines/no-prefix-cluster": "error",
    "landmines/no-project-max-workers": "error",
    "landmines/package-scripts": "error",
    "max-depth": "error",
    "max-lines": ["error", 300],
    "max-params": "error",
    "no-implicit-coercion": "error",
    "no-negated-condition": "error",
    "no-useless-assignment": "error",
    "node/no-process-env": "error",
    "oxc/no-map-spread": "error",
    "promise/no-return-in-finally": "error",
    "typescript/consistent-type-assertions": [
      "error",
      { assertionStyle: "never" },
    ],
    "typescript/no-require-imports": "error",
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
    "unicorn/explicit-length-check": "error",
    "unicorn/no-process-exit": "error",
    "unicorn/no-useless-iterator-to-array": "error",
    "unicorn/prefer-global-this": "error",
    "unicorn/prefer-reflect-apply": "error",
    "unicorn/prefer-string-raw": "error",
    "vite-plus/prefer-vite-plus-imports": "error",
  },
};
