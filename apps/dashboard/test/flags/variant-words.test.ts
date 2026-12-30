import { describe, expect, it } from "@effect/vitest";
import { flagOf } from "@louver/contracts/test-overview";
import * as Arr from "effect/Array";

import { variantName } from "#dashboard/flags/variant-words.ts";
import { english } from "#test/setup/translators.ts";

describe(variantName, () => {
  it("is unique when two variants have the same value", () => {
    const flag = flagOf(1, {
      defaultVariants: { off: "control", on: "treatment" },
      variants: [
        { id: "control", value: false },
        { id: "treatment", value: true },
        { id: "holdout", value: false },
      ],
    });

    expect(
      Arr.map(flag.variants, ({ id }) => variantName(english, flag, id))
    ).toStrictEqual(["control", "treatment", "holdout"]);
  });
});
