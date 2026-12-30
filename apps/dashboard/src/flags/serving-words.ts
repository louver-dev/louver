import type { ListedFlagSchema } from "@louver/contracts/flag/list/answer";
import { isOnAndOff } from "@louver/contracts/flag/variants";
import type { WithVariants } from "@louver/contracts/flag/variants";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import type { Translator } from "#dashboard/texts/i18n.ts";

import { variantName } from "./variant-words.ts";

/**
 * What a flag serves in an environment, in a few words. A flag that serves several variants has
 * their `shares`, and everything else a `state`. `notes` come after that, such as "by organization" or "2 rules".
 */
export const servingWords = (
  i18n: Translator,
  flag: WithVariants,
  {
    dividedBy,
    hasTargets,
    rules,
    shares,
    state,
  }: (typeof ListedFlagSchema.Type)["serving"]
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
      ...dividedBy.pipe(
        Option.map((kind) => i18n.text("flags.byKind", { kind })),
        Option.toArray
      ),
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
