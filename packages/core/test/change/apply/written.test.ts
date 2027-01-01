import { it } from "@fast-check/vitest";
import { apply } from "@louver/core/change/apply";
import { changeFlag, deleteFlag } from "@louver/core/change/flag-steps";
import { InvalidChangeError } from "@louver/core/change/invalid-change-error";
import {
  changeSegment,
  deleteSegment,
} from "@louver/core/change/segment-steps";
import type { Step } from "@louver/core/change/step";
import type { Json } from "@louver/core/ruleset/flag";
import type { SavedFlags } from "@louver/core/saved";
import { nothingSaved } from "@louver/core/saved";
import { isSaved } from "@louver/core/saved/is-saved";
import {
  array,
  constant,
  constantFrom,
  dictionary,
  letrec,
  oneof,
  string,
  tuple,
} from "fast-check";
import { describe, expect, vi } from "vite-plus/test";

import { at, checkout, color, editor, turnOn } from "#test/setup/changes.ts";

const { value } = letrec<{ readonly value: Json }>((tie) => ({
  value: oneof(
    { maxDepth: 3 },
    constantFrom(null, true, -0, 1.5, Number.NaN, Number.POSITIVE_INFINITY),
    string({ unit: "binary" }),
    array(tie("value"), { maxLength: 2 }),
    dictionary(string(), tie("value"), { maxKeys: 2 })
  ),
}));

const step = oneof(
  constantFrom(
    turnOn(),
    turnOn({ percent: 12.5, replace: true }),
    turnOn({ replace: true, users: ["ada"], where: { plan: "pro" } }),
    deleteFlag("checkout"),
    deleteFlag(color)
  ),
  tuple(constantFrom(checkout, color), value).map(([flag, added]) =>
    changeFlag(flag, "salt", (before) => ({
      ...before,
      variants: [
        ...before.variants,
        { id: `v${before.variants.length}`, value: added },
      ],
    }))
  ),
  string().map((text) =>
    changeSegment("testers", (segment) => ({
      ...segment,
      description: text,
      included: [{ keys: [text], kind: "user" }],
    }))
  ),
  constant(deleteSegment("testers"))
);

const applyOrRefuse = (saved: SavedFlags, next: Step) => {
  try {
    return apply(saved, next, { at, person: editor })?.next ?? saved;
  } catch (error) {
    if (error instanceof InvalidChangeError) {
      return saved;
    }

    throw error;
  }
};

describe(apply, () => {
  it.prop([array(step, { minLength: 1 })])(
    "returns flags that come back the same from a database, or refuses the change",
    (steps) => {
      let saved: SavedFlags = nothingSaved;

      for (const next of steps) {
        saved = applyOrRefuse(saved, next);

        const text = JSON.stringify(saved);
        const loaded: unknown = JSON.parse(text);

        expect(loaded).toStrictEqual(saved);

        expect(isSaved(loaded, vi.fn<() => void>())).toBe(true);
      }
    }
  );
});
