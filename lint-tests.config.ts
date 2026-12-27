import { scopePlaywright } from "ultracite/oxlint/playwright/js-plugins";
import vitest from "ultracite/oxlint/vitest";

import { disable, enableAll } from "./lint-presets.config.ts";
import type { Rules } from "./lint-presets.config.ts";

/** The functions of Effect that define a test. */
export const effectTests = {
  additionalTestBlockFunctions: ["it.effect", "it.live", "it.effect.prop"],
};

/** The rules for tests. */
export const testRules: Rules = {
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
  "import/no-nodejs-modules": [
    "error",
    {
      allow: [
        "node:assert/strict",
        "node:async_hooks",
        "node:events",
        "node:http",
        "node:net",
        "node:stream/consumers",
        "node:timers/promises",
        "node:util",
        "node:zlib",
      ],
    },
  ],
  "max-lines-per-function": ["error", 400],
  "max-statements": ["error", 25],
  "vitest/no-standalone-expect": ["error", effectTests],
  "vitest/prefer-lowercase-title": ["error", { ignore: ["describe"] }],
  "vitest/valid-title": ["error", { ignoreTypeOfDescribeName: true }],
  ...disable({
    "Names the steps of a test": ["effecttsgo/yield-in-call-argument"],
    "Asks for the opposite of another active rule": [
      "vitest/prefer-to-be-falsy",
      "vitest/prefer-to-be-truthy",
    ],
    "Asks for the opposite of the Effect documentation": [
      "effecttsgo/strict-effect-provide",
    ],
    "Protects code that runs for users": [
      "no-magic-numbers",
      "unicorn/no-null",
    ],
  }),
};

const browserTests = ["e2e/test/**"];

/** The rules for the browser tests, and for the program that fuzzes the dashboard. */
export const browserTestOverrides: { files: string[]; rules: Rules }[] = [
  {
    files: browserTests,
    rules: {
      ...enableAll(scopePlaywright({ files: browserTests }).overrides),
      ...disable({
        "Lets a test go on after a step that failed": [
          "playwright/require-soft-assertions",
        ],
        "Wants tags, but every run takes all tests": [
          "playwright/require-tags",
        ],
      }),
    },
  },
  {
    files: ["e2e/test/fuzz/fuzz.run.ts"],
    rules: disable({
      "Reports correct code: this program has no tests": [
        "playwright/no-nth-methods",
        "playwright/require-hook",
      ],
    }),
  },
];
