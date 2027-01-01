import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import { selectJsPlugins } from "ultracite/oxlint/js-plugins";
import type { UserConfig } from "vite-plus";

/** The rules of the linter with their levels and options. */
export type Rules = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>;

const offInPresets: Readonly<Record<string, readonly string[]>> = {
  "Asks for the opposite of another active rule": [
    "import/exports-last",
    "import/group-exports",
    "import/no-named-export",
    "import/prefer-default-export",
    "init-declarations",
    "jsdoc/require-param-type",
    "jsdoc/require-returns-type",
    "no-undefined",
    "react/react-in-jsx-scope",
    "sonarjs/file-header",
    "sonarjs/no-wildcard-import",
    "sort-keys",
    "typescript/explicit-function-return-type",
    "typescript/explicit-module-boundary-types",
    "unicorn/number-literal-case",
    "vitest/no-importing-vitest-globals",
  ],
  "Forbids a part of the language": [
    "no-ternary",
    "oxc/no-async-await",
    "oxc/no-optional-chaining",
    "oxc/no-rest-spread-properties",
  ],
  "Packages for other people have stricter rules for documentation": [
    "jsdoc/require-param",
    "jsdoc/require-returns",
  ],
  "Reports correct code": [
    "sonarjs/no-empty-test-file",
    "sonarjs/no-implicit-dependencies",
    "sonarjs/no-reference-error",
    "vitest/require-test-timeout",
  ],
};

const staysOff = Arr.flatten(Record.values(offInPresets));

/**
 * Turns on every rule of the presets, also those that a preset leaves off.
 *
 * @param presets - The presets of a group of files.
 * @returns The rules of all presets.
 */
export const enableAll: (
  presets: readonly { readonly rules?: Rules }[]
) => Rules = (presets) =>
  Fn.pipe(
    presets,
    Arr.flatMap(({ rules }) => Record.toEntries(rules ?? {})),
    Record.fromEntries,
    Record.map((level, rule) =>
      level === "off" && !Arr.contains(staysOff, rule) ? "error" : level
    )
  );

/**
 * Turns rules off.
 *
 * @param reasons - The rules, grouped by the reason why they are off.
 * @returns The rules with the level `off`.
 */
export const disable = (reasons: Readonly<Record<string, readonly string[]>>) =>
  Record.fromIterableWith(Arr.flatten(Record.values(reasons)), (rule) => [
    rule,
    "off" as const,
  ]);

/**
 * Turns on every rule of a plugin that looks for security problems.
 *
 * @param plugin - The plugin.
 * @returns The rules with the level `error`.
 */
export const enableSecurity = ({
  meta: { name },
  rules,
}: {
  readonly meta: { readonly name: string };
  readonly rules: Readonly<Record<string, { readonly category?: string }>>;
}) =>
  Record.fromIterableWith(
    Record.keys(
      Record.filter(rules, ({ category }) => category === "Security")
    ),
    (rule) => [`${name}/${rule}`, "error" as const]
  );

/** The rules that are off in code with Effect. */
export const inEffectCode = disable({
  "Asks for the opposite of another active rule": [
    "typescript/promise-function-async",
  ],
  "Asks for the opposite of the Effect documentation": [
    "effecttsgo/missing-pipeable-signature",
    "effecttsgo/new-schema-class",
    "effecttsgo/no-static-layer-on-service",
    "effecttsgo/prefer-barrel-import",
  ],
  "Mistakes Effect functions for methods of arrays and promises": [
    "github/array-foreach",
    "github/no-then",
    "promise/prefer-await-to-then",
    "unicorn/no-array-callback-reference",
    "unicorn/no-array-for-each",
    "unicorn/no-array-method-this-argument",
    "unicorn/throw-new-error",
  ],
  "Is for packages that promise a stability": ["effecttsgo/api-stability-leak"],
  "Knows only the test functions of Vitest": ["sonarjs/no-empty-test-file"],
  "Takes the types of Effect for mutable ones": [
    "typescript/prefer-readonly-parameter-types",
  ],
});

const publicDocs: Rules = {
  ...enableAll(selectJsPlugins(["jsdoc-js", "tsdoc"]).overrides),
  ...Record.fromIterableWith(
    [
      "check-access",
      "check-alignment",
      "check-indentation",
      "check-line-alignment",
      "check-property-names",
      "check-syntax",
      "check-template-names",
      "check-values",
      "convert-to-jsdoc-comments",
      "empty-tags",
      "escape-inline-tags",
      "implements-on-classes",
      "imports-as-dependencies",
      "informative-docs",
      "multiline-blocks",
      "no-bad-blocks",
      "no-blank-block-descriptions",
      "no-blank-blocks",
      "no-defaults",
      "no-multi-asterisks",
      "no-types",
      "no-undefined-types",
      "normalize-see-links",
      "reject-any-type",
      "reject-function-type",
      "require-asterisk-prefix",
      "require-description",
      "require-description-complete-sentence",
      "require-hyphen-before-param-description",
      "require-param-description",
      "require-param-name",
      "require-rejects",
      "require-returns-check",
      "require-returns-description",
      "require-template",
      "require-template-description",
      "require-throws",
      "require-throws-description",
      "sort-tags",
    ],
    (rule) => [`jsdoc-js/${rule}`, "error" as const]
  ),
  "jsdoc-js/check-param-names": ["error", { checkDestructured: false }],
  "jsdoc-js/tag-lines": ["error", "never", { startLines: 1 }],
  "jsdoc/check-tag-names": ["error", { definedTags: ["stability"] }],
};

/** The rules of the packages for other people. */
export const publicPackageOverrides: NonNullable<
  NonNullable<UserConfig["lint"]>["overrides"]
> = [
  {
    files: ["packages/{effect,js,react}/src/**"],
    plugins: ["effecttsgo"],
    rules: { "effecttsgo/api-stability-leak": "error", ...publicDocs },
  },
  {
    files: ["packages/{effect/src/louver,js/src/index,react/src/index}.ts"],
    rules: disable({
      "Apps import every type from the package itself": [
        "landmines/max-exports-per-module",
      ],
    }),
  },
  {
    files: ["packages/effect/src/index.ts"],
    rules: disable({
      "Like effect itself, the main entry only names the modules": [
        "oxc/no-barrel-file",
      ],
    }),
  },
];
