import * as Arr from "effect/Array";

import type { Serving } from "../domain/serving.ts";
import { isOnAndOff } from "../domain/variants.ts";
import type { WithVariants } from "../domain/variants.ts";
import type { Translator } from "../i18n.ts";
import { variantName } from "./variant-words.ts";

/**
 * What a flag serves in an environment, in a few words. A flag that serves several variants has
 * their `shares`, and everything else a `state`. `notes` come after that, such as "2 rules".
 */
export const servingWords = (
  i18n: Translator,
  flag: WithVariants,
  { hasTargets, rules, shares, state }: Serving
) => {
  const active = Arr.filter(shares, ({ tone }) => tone !== "stone");

  if (state !== "partial") {
    return {
      notes: isOnAndOff(flag) ? [] : Arr.map(active, ({ variant }) => variant),
      shares: [],
      state: i18n.text(`flags.state.${state}`),
    };
  }

  return {
    notes: [
      ...(rules > 0 ? [i18n.text("flags.rules", { count: rules })] : []),
      ...(hasTargets ? [i18n.text("flags.exceptions")] : []),
    ],
    shares: Arr.map(
      Arr.isReadonlyArrayNonEmpty(active) ? active : shares,
      ({ share, variant }) => ({
        name: variantName(i18n, flag, variant),
        percent: i18n.percent(share),
        variant,
      })
    ),
    state: i18n.text(`flags.state.${state}`),
  };
};
