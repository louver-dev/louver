import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Record from "effect/Record";
import type { UserConfig } from "vite-plus";

/** The rules of the linter with their levels and options. */
export type Rules = NonNullable<NonNullable<UserConfig["lint"]>["rules"]>;

const offInPresets: Readonly<Record<string, readonly string[]>> = {
  "Asks for the opposite of another active rule": [
    "capitalized-comments",
    "import/exports-last",
    "import/group-exports",
    "import/no-named-export",
    "import/prefer-default-export",
    "init-declarations",
    "jsdoc/require-param-type",
    "jsdoc/require-returns-type",
    "landmines/test-dir-only-cross-functional",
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
    "import/no-relative-parent-imports",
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
