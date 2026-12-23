import type { Reason } from "./zones.ts";

export const oxlintReasons: readonly Reason[] = [
  {
    reason: "TypeScript reports it.",
    rules: [
      "import/{export,extensions,named}",
      "no-undef",
      "react/react-in-jsx-scope",
      "sonarjs/no-reference-error",
    ],
  },
  {
    reason: "TypeScript has the types.",
    rules: ["jsdoc/require-{param,returns}-type"],
  },
  {
    reason: "TSDoc has no `@yields`.",
    rules: ["jsdoc/require-yields{,-type}"],
  },
  {
    reason:
      "oxlint has the same rules under `jsdoc`. Only require-jsdoc is missing there.",
    rules: ["jsdoc-js/*"],
  },
  {
    reason:
      "The preset turns on what fits every project. The rest repeats oxlint, needs a library that Louver does not use, or judges a design.",
    rules: ["react-doctor/*"],
  },
  {
    reason: "unicorn/prefer-dom-node-dataset asks for the opposite.",
    rules: ["github/no-dataset"],
  },
  {
    reason: "Reports code that is correct.",
    rules: [
      "github/{no-implicit-buggy-globals,no-then,unescaped-html-literal}",
    ],
  },
  {
    reason: "The compiler infers the type, landmines forbids writing it.",
    rules: ["typescript/explicit-{function-return-type,module-boundary-types}"],
  },
  {
    reason: "Members are public by default, writing it adds nothing.",
    rules: ["typescript/explicit-member-accessibility"],
  },
  {
    reason: "Another rule that is on reports the same code.",
    rules: [
      "landmines/max-file-lines",
      "sonarjs/{cyclomatic-complexity,max-lines,nested-control-flow,no-nested-conditional,no-unused-vars}",
      "typescript/{no-var-requires,require-await}",
      "unicorn/no-nested-ternary",
    ],
  },
  {
    reason:
      "Complexity, nesting and file length have limits. A long but simple function and many imports are no defect.",
    rules: [
      "import/max-dependencies",
      "max-lines-per-function",
      "max-statements",
      "sonarjs/max-lines-per-function",
      "unicorn/max-nested-calls",
    ],
  },
  {
    reason: "The formatter decides.",
    rules: ["landmines/padding-between-statements", "sort-imports"],
  },
  {
    reason:
      "landmines/no-comments leaves only doc comments, directives and SAFETY.",
    rules: [
      "capitalized-comments",
      "sonarjs/{comment-regex,file-header,fixme-tag,todo-tag}",
    ],
  },
  {
    reason: "import/no-default-export already forbids default exports.",
    rules: ["import/{no-anonymous-default-export,prefer-default-export}"],
  },
  {
    reason: "Forbids named exports, which this repository uses everywhere.",
    rules: ["import/no-named-export"],
  },
  {
    reason:
      "`export` stands at each declaration, in the order that reads best.",
    rules: ["import/{exports-last,group-exports}"],
  },
  {
    reason: "Every file is a module: `moduleDetection` is `force`.",
    rules: ["import/unambiguous"],
  },
  {
    reason: "Namespace imports are fine: bundlers still shake the tree.",
    rules: ["import/no-namespace", "sonarjs/no-wildcard-import"],
  },
  {
    reason: "Forbids normal language features.",
    rules: [
      "{no-continue,no-ternary,no-undefined}",
      "oxc/{no-async-await,no-optional-chaining,no-rest-spread-properties}",
      "sonarjs/{arrow-function-convention,elseif-without-else}",
      "unicorn/no-null",
    ],
  },
  {
    reason: "Too many correct lines break it.",
    rules: [
      "{id-length,init-declarations,no-magic-numbers}",
      "typescript/prefer-readonly-parameter-types",
    ],
  },
  {
    reason: "The order of keys can change what the code does.",
    rules: ["sort-keys"],
  },
  {
    reason: "Effect uses `_tag` and calls capitalized functions without `new`.",
    rules: ["{new-cap,no-underscore-dangle}"],
  },
  {
    reason: "Reads every name that ends in Sync, such as Effect.runSync.",
    rules: ["node/no-sync"],
  },
  {
    reason: "Both styles are fine in a module.",
    rules: ["node/no-top-level-await", "unicorn/prefer-top-level-await"],
  },
  {
    reason: "Does nothing until it gets a list of names.",
    rules: ["{no-restricted-exports,no-restricted-properties}"],
  },
  {
    reason: "Its fix and an anti-slop rule undo each other.",
    rules: [
      "typescript/consistent-indexed-object-style",
      "unicorn/no-immediate-mutation",
    ],
  },
  {
    reason: "Its fix fights the formatter: oxc issue 21949.",
    rules: ["unicorn/number-literal-case"],
  },
  {
    reason: "Fallow reports unlisted dependencies.",
    rules: ["sonarjs/no-implicit-dependencies"],
  },
  {
    reason: "File names are in kebab case.",
    rules: ["sonarjs/file-name-differ-from-class"],
  },
  {
    reason: "Does not see the tests of `it.effect`.",
    rules: ["sonarjs/no-empty-test-file"],
  },
  {
    reason: "Tests live in `test/` and mirror `src/`.",
    rules: ["landmines/{colocated-tests,test-dir-only-cross-functional}"],
  },
  {
    reason: "Reads the configuration of Turborepo.",
    rules: ["landmines/declared-test-inputs"],
  },
  {
    reason: "A folder for scripts is allowed.",
    rules: ["landmines/no-scripts-directory"],
  },
  {
    reason: "Vitest globals are off, so each test imports what it uses.",
    rules: ["vitest/{no,prefer}-importing-vitest-globals"],
  },
  {
    reason: "Hooks are allowed.",
    rules: ["vitest/{no-hooks,require-hook}"],
  },
  {
    reason: "Asks for more than most tests need.",
    rules: ["vitest/{prefer-expect-assertions,require-test-timeout}"],
  },
  {
    reason: "Fights vitest/prefer-describe-function-title.",
    rules: ["vitest/prefer-lowercase-title"],
  },
  {
    reason: "Fights vitest/prefer-called-once.",
    rules: ["vitest/prefer-called-times"],
  },
  {
    reason: "The single padding rules are on.",
    rules: ["vitest/padding-around-all"],
  },
  {
    reason: "Weaker than vitest/prefer-strict-boolean-matchers.",
    rules: ["vitest/prefer-to-be-{falsy,truthy}"],
  },
  {
    reason: "A new object in a prop rarely costs anything that a user can see.",
    rules: ["react-perf/*"],
  },
  {
    reason: "Focus on open is right in dialogs.",
    rules: ["jsx-a11y/no-autofocus"],
  },
  {
    reason:
      "Only class components need it, react/prefer-function-component is on.",
    rules: ["react/require-render-return"],
  },
  {
    reason: "func-style covers it.",
    rules: ["react/function-component-definition"],
  },
  {
    reason: "Helps fast refresh only and forbids normal modules.",
    rules: ["react/only-export-components"],
  },
  {
    reason: "Forbids normal JSX.",
    rules: [
      "react/{forbid-component-props,jsx-boolean-value,jsx-filename-extension,jsx-max-depth,jsx-no-literals,jsx-props-no-spreading,no-multi-comp}",
    ],
  },
];
