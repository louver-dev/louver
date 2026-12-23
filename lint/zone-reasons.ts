import type { Reason, ZoneName } from "./zones.ts";

const coreTests = "core tests";
const helper = "test helper";
const plainTests: readonly ZoneName[] = [coreTests, "react tests"];
const reactSource: readonly ZoneName[] = ["docs", "react"];
const published: readonly ZoneName[] = ["effect-ui", "louver", "mcp"];

const effectSource: readonly ZoneName[] = [
  "api",
  "auth",
  "config",
  "contracts",
  "dashboard",
  "db",
  "infra",
  "rpc",
  "server",
  "worker",
  ...published,
];

export const tests: readonly ZoneName[] = [...plainTests, "server tests"];
export const react: readonly ZoneName[] = [...reactSource, "react tests"];

export const effect: readonly ZoneName[] = [
  ...effectSource,
  "server tests",
  helper,
];

export const plainPackages: readonly ZoneName[] = [
  "bucket",
  "core",
  "react",
  ...plainTests,
];

const internal = effectSource.filter(
  (zone) => zone !== "louver" && zone !== "mcp"
);

const withoutEffect: readonly ZoneName[] = ["docs", ...plainPackages];

export const zoneReasons: readonly Reason[] = [
  {
    reason: "This code does not use Effect.",
    rules: ["effecttsgo/*"],
    zones: withoutEffect,
  },
  {
    reason: "Asks for a Schema, which this code does not have.",
    rules: ["anti-slop/no-runtime-typeof"],
    zones: withoutEffect,
  },
  {
    reason: "Only the published packages promise a stable API.",
    rules: ["effecttsgo/api-stability-leak"],
    zones: effect.filter((zone) => !published.includes(zone)),
  },
  {
    reason: "A test provides its layers where it runs.",
    rules: ["effecttsgo/strict-effect-provide"],
    zones: [...tests, helper],
  },
  {
    reason: "Rpc, HttpApi and effect/process are unstable in Effect 4.2.",
    rules: ["effecttsgo/unstable-api-usage"],
  },
  {
    reason: "Plain JavaScript methods stay the default for these types.",
    rules: ["effecttsgo/prefer-effect-{array,record,string}"],
  },
  {
    reason: "Effect's own guide uses `new` and `static readonly layer`.",
    rules: ["effecttsgo/{new-schema-class,no-static-layer-on-service}"],
  },
  {
    reason:
      "typescript/strict-boolean-expressions covers it and still allows a check for null.",
    rules: ["effecttsgo/strict-boolean-expressions"],
  },
  {
    reason: "arrow-body-style covers it.",
    rules: ["effecttsgo/unnecessary-arrow-block"],
  },
  {
    reason: "Asks for the opposite of effecttsgo/prefer-namespace-import.",
    rules: ["effecttsgo/prefer-barrel-import"],
  },
  {
    reason: "Deprecated.",
    rules: ["effecttsgo/prefer-schema-over-json"],
  },
  {
    reason: "A matter of taste, no bug behind it.",
    rules: [
      "effecttsgo/{missed-pipeable-opportunity,missing-pipeable-signature,yield-in-call-argument}",
    ],
  },
  {
    reason: "effecttsgo/global-console covers it.",
    rules: ["no-console"],
    zones: effect,
  },
  {
    reason: "Matches names, so it reports Effect code that has no promise.",
    rules: ["promise/prefer-await-to-{callbacks,then}"],
    zones: effect,
  },
  {
    reason: "Contradicts effecttsgo/async-function.",
    rules: ["typescript/promise-function-async"],
    zones: effect,
  },
  {
    reason:
      "Reads Effect.forEach as an array method. semguard's array-callbacks-in-place covers arrays.",
    rules: ["github/array-foreach"],
    zones: effect,
  },
  {
    reason: "Only the packages on npm have a public API.",
    rules: ["jsdoc/require-{param,returns}", "jsdoc-js/require-jsdoc"],
    zones: ["bucket", "core", "docs", ...tests, ...internal, helper],
  },
  {
    reason:
      "Reads Effect.forEach and Effect.map as array methods. semguard's array-callbacks-in-place covers arrays.",
    rules: ["unicorn/no-array-{callback-reference,for-each}"],
    zones: effect,
  },
  {
    reason: "Reads Effect.forEach and tagged errors as Array and Error.",
    rules: ["unicorn/{no-array-method-this-argument,throw-new-error}"],
    zones: effect,
  },
  {
    reason: "effecttsgo/node-builtin-import covers what Effect replaces.",
    rules: ["import/no-nodejs-modules"],
    zones: effect,
  },
  {
    reason: "The docs build and tests of plain packages run on Node.",
    rules: ["import/no-nodejs-modules"],
    zones: ["docs", ...plainTests],
  },
  {
    reason: "No bundler builds the tooling.",
    rules: ["react-doctor/no-dynamic-import-path"],
    zones: ["config"],
  },
  {
    reason: "The tool or Cloudflare loads the default export of the file.",
    rules: ["import/no-default-export"],
    zones: ["config", "worker"],
  },
  {
    reason: "MurmurHash3 is made of bit operations.",
    rules: ["no-bitwise"],
    zones: ["bucket"],
  },
  {
    reason: "Fixtures are long and repeat strings.",
    rules: ["max-lines", "sonarjs/no-duplicate-string"],
    zones: [...tests, helper],
  },
  {
    reason: "No React here.",
    rules: ["{jsx-a11y,react,react-perf}/*"],
    zones: [...effect, "bucket", "core", coreTests],
  },
  {
    reason: "No test file.",
    rules: ["vitest/*"],
    zones: [...reactSource, ...effectSource, "bucket", "core", helper],
  },
  {
    reason: "The repository has no Jest, Next.js or Vue.",
    rules: ["{jest,nextjs,vue}/*"],
  },
];
