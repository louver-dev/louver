import { it } from "@fast-check/vitest";
import { isSame } from "@louver/core/is-same";
import type { Json } from "@louver/core/ruleset/flag";
import { array, constantFrom, dictionary, letrec, oneof } from "fast-check";
import { describe, expect } from "vite-plus/test";

const names = ["a", "b"];

const { json } = letrec<{ readonly json: Json }>((tie) => ({
  json: oneof(
    { maxDepth: 3 },
    constantFrom(null, false, 0, 1, "", "1"),
    array(tie("json"), { maxLength: 2 }),
    dictionary(constantFrom(...names), tie("json"), { maxKeys: 2 })
  ),
}));

describe(isSame, () => {
  it.prop([json, json])(
    "is true exactly when JSON is the same, apart from the order of properties",
    (left, right) => {
      expect(isSame(left, right)).toBe(
        JSON.stringify(left, names) === JSON.stringify(right, names)
      );
    }
  );
});
