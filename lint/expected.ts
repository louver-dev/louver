import core from "ultracite/oxlint/core";

import { effectImports, effectTests, helperImports } from "./config.ts";
import type { RuleOptions } from "./rules-off/oxlint.ts";
import { effect, plainPackages, react, tests } from "./zone-reasons.ts";

export const settings = {
  ignorePatterns: [
    ...core.ignorePatterns,
    ".agents",
    ".claude",
    ".codex",
    ".impeccable",
    "skills-lock.json",
  ],
  jsPlugins: [
    "anti-slop",
    "github",
    "jsdoc-js",
    "landmines",
    "react-doctor",
    "sonarjs",
    "tsdoc",
    "vite-plus",
  ],
  options: ["denyWarnings", "typeAware", "typeCheck"],
  packs: [
    "anti-slop",
    "bash",
    "datalog",
    "json",
    "spock",
    "sql",
    "sql-postgres",
    "structure",
    "toml",
    "typescript",
    "yaml",
  ],
  plugins: [
    "import",
    "jsdoc",
    "node",
    "oxc",
    "promise",
    "typescript",
    "unicorn",
  ],
  ready: [
    "vp check --continue-on-error",
    "vpx lint/check-workspaces.ts",
    "fallow --fail-on-issues --no-cache --quiet",
    "fallow health --css --fail-on-issues --no-cache --quiet",
    "fallow security --fail-on-issues --no-cache --quiet",
    "semguard check --no-server",
    "spock check spec",
    "vpx packages/db/scripts/migrations.ts",
    "vp run @louver/worker#typegen",
    "git diff --exit-code apps/worker/src/env.gen.ts",
    "vpx lint/rules-off.ts",
    "vp pack",
    "vp test run",
  ],
};

export const ruleOptions: readonly RuleOptions[] = [
  {
    name: "anti-slop/no-runtime-typeof",
    options: [{ allowInTypeGuards: false }],
  },
  {
    name: "no-restricted-imports",
    options: [{ patterns: [helperImports] }],
    zones: effect,
  },
  {
    name: "no-restricted-imports",
    options: [{ patterns: [effectImports] }],
    zones: plainPackages,
  },
  {
    name: "no-unmodified-loop-condition",
    options: [{ checkConditionalExpressions: true }],
  },
  {
    name: "react/jsx-no-target-blank",
    options: [{ forms: true }],
    zones: react,
  },
  {
    name: "typescript/consistent-type-assertions",
    options: [{ assertionStyle: "never" }],
  },
  {
    name: "typescript/no-unnecessary-type-assertion",
    options: [{ checkLiteralConstAssertions: true }],
  },
  {
    name: "typescript/strict-boolean-expressions",
    options: [{ allowNumber: false, allowString: false }],
  },
  { name: "vitest/expect-expect", options: [effectTests], zones: tests },
  {
    name: "vitest/no-standalone-expect",
    options: [effectTests],
    zones: tests,
  },
];
