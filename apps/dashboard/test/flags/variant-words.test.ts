import { describe, expect, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import { variantName } from "../../src/flags/variant-words.ts";
import { flagOf } from "../setup/overview.ts";
import { english } from "../setup/translators.ts";

const namesIn = (flag: ReturnType<typeof flagOf>) =>
  Arr.map(flag.variants, ({ id }) => variantName(english, flag, id));

describe(variantName, () => {
  it("is On or Off for a flag that only turns something on and off", () => {
    expect(namesIn(flagOf(1))).toStrictEqual(["On", "Off"]);
  });

  it("is unique when two variants have the same value", () => {
    const flag = flagOf(1, {
      defaultVariants: { off: "control", on: "treatment" },
      variants: [
        { id: "control", value: false },
        { id: "treatment", value: true },
        { id: "holdout", value: false },
      ],
    });

    expect(namesIn(flag)).toStrictEqual(["control", "treatment", "holdout"]);
  });
});
