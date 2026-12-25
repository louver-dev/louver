import type { VariantsSchema } from "@louver/contracts/ruleset/flag";
import * as Arr from "effect/Array";
import * as Predicate from "effect/Predicate";

/** Whatever has variants, such as a flag. */
export interface WithVariants {
  readonly variants: typeof VariantsSchema.Type;
}

/** Whether a flag only turns something on and off, and has no variants of its own. */
export const isOnAndOff = ({ variants }: WithVariants) =>
  Arr.every(variants, ({ value }) => Predicate.isBoolean(value));

const tones = ["green", "sky", "rust"] as const;

/** The variants with a tone each. The one for an off flag stands at the end, in the tone `stone`. */
export const tonedVariants = (
  { variants }: WithVariants,
  offVariant: string
) => [
  ...Arr.map(
    Arr.filter(variants, ({ id }) => id !== offVariant),
    ({ id }, index) => ({
      tone: tones[index % tones.length] ?? "green",
      variant: id,
    })
  ),
  { tone: "stone" as const, variant: offVariant },
];
