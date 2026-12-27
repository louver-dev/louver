import { presets as effectPresets } from "@effect/tsgo/oxlint-presets";
import * as Record from "effect/Record";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import landmines from "ultracite/oxlint/landmines";
import react from "ultracite/oxlint/react";
import typedJavascript from "ultracite/oxlint/typed-javascript";
import vitest from "ultracite/oxlint/vitest";
import type { UserConfig } from "vite-plus";

import type { Rules } from "./lint-presets.config.ts";
import {
  disable,
  enableAll,
  inEffectCode,
  inTests,
} from "./lint-presets.config.ts";

export const ignorePatterns = [
  ...core.ignorePatterns,
  ".{agents,claude,codex,impeccable}",
  "skills-lock.json",
];

const magicNumbers = "no-magic-numbers";

const plugins = selectJsPlugins(["github", "react-doctor", "sonarjs", "tsdoc"]);
const withoutEffect = ["packages/{core,client,react}/**"];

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
    { name: "durability", specifier: "@durability/lint" },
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
      files: [
        "{apps,infra,packages,test}/**",
        "e2e/{*,test/*,test/{setup,sign-in}/*,**/*.run}.ts",
        "*.config.ts",
      ],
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
      files: ["e2e/**"],
      plugins: ["effecttsgo"],
      rules: disable({
        "Playwright runs async functions": ["effecttsgo/async-function"],
      }),
    },
    {
      files: ["packages/{client,effect,mcp,react}/src/**"],
      plugins: ["effecttsgo"],
      rules: {
        ...enableAll(selectJsPlugins(["jsdoc-js", "tsdoc"]).overrides),
        "effecttsgo/api-stability-leak": "error",
        "jsdoc-js/informative-docs": "error",
        "jsdoc-js/require-throws": "error",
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
      files: ["apps/dashboard/**", "packages/{i18n,ui}/**"],
      rules: {
        "sonarjs/function-name": [
          "error",
          { format: "^[_a-zA-Z][a-zA-Z0-9]*$" },
        ],
      },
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
      },
    },
    {
      files: ["packages/react/test/**"],
      plugins: react.plugins,
      rules: disable({
        "A test has several small components": ["react/no-multi-comp"],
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
        "vitest/prefer-expect-assertions": [
          "error",
          {
            onlyFunctionsWithExpectInCallback: true,
            onlyFunctionsWithExpectInLoop: true,
          },
        ],
        "vitest/require-hook": [
          "error",
          {
            allowedFunctionCalls: [
              "NodeRuntime.runMain",
              "layer",
              "onEachDatabase",
              "onPostgres",
              "onSqlite",
              "withLayer",
            ],
          },
        ],
        "max-lines-per-function": ["error", 400],
        "max-statements": ["error", 25],
        "vitest/no-standalone-expect": ["error", effectTests],
        "vitest/prefer-lowercase-title": ["error", { ignore: ["describe"] }],
        "vitest/valid-title": ["error", { ignoreTypeOfDescribeName: true }],
        ...inTests,
      },
    },
    {
      files: ["packages/{i18n,ui}/test/**"],
      plugins: ["vitest"],
      rules: {
        "vitest/expect-expect": [
          "error",
          {
            ...effectTests,
            assertFunctionNames: [
              "expect",
              "assert",
              "play.expect",
              "scene.expect",
              "scene.**.expect",
            ],
          },
        ],
      },
    },
  ],
  rules: {
    ...enableAll([core, plugins, antiSlop, landmines]),
    "durability/abort-after-sync": "error",
    "durability/no-alarm-changes-in-alarm-handler": "error",
    "durability/no-alarm-changes-in-constructor": "error",
    "durability/no-deferred-storage-writes": "error",
    "durability/no-delete-all-in-transaction": "error",
    "durability/no-wait-until-in-durable-object": "error",
    "durability/one-durable-object-per-worker": "error",
    "durability/transaction-sync-callback": "error",
    "func-names": ["error", "always", { generators: "never" }],
    "github/filenames-match-regex": [
      "error",
      String.raw`^[a-z0-9-]+(?:\.(?:(?:integration|isolated)\.test|[a-z0-9-]+))?$`,
    ],
    "id-length": ["error", { checkGeneric: false, exceptions: ["_"] }],
    "import/no-namespace": [
      "error",
      {
        ignore: [
          "../src/schema/**",
          "@alchemy.run/*",
          "@effect/**",
          "@louver/**",
          "alchemy",
          "effect/**",
        ],
      },
    ],
    "import/no-nodejs-modules": ["error", { allow: ["node:async_hooks"] }],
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
    "sonarjs/arrow-function-convention": [
      "error",
      { requireBodyBraces: false, requireParameterParentheses: true },
    ],
    "sort-imports": ["error", { ignoreDeclarationSort: true }],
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
    "typescript/prefer-readonly-parameter-types": [
      "error",
      {
        allow: [
          "AbortSignal",
          "AddressInfo",
          "Error",
          "IncomingMessage",
          "ReactNode",
          "ServerResponse",
          "Uint8Array",
        ],
        ignoreInferredTypes: true,
        treatMethodsAsReadonly: true,
      },
    ],
    "typescript/strict-boolean-expressions": [
      "error",
      { allowNumber: false, allowString: false },
    ],
    "unicorn/max-nested-calls": ["error", { max: 6 }],
    "unicorn/no-useless-iterator-to-array": "error",
    "vite-plus/prefer-vite-plus-imports": "error",
    ...disable({
      "Tests mirror the src folder": ["landmines/colocated-tests"],
    }),
  },
};
