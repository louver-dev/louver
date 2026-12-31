import { isMatch } from "@louver/contracts/list/search";
import type { Choice } from "@louver/ui/choices";
import * as Arr from "effect/Array";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** What a filter says that can be without some of its options. */
export interface MoreOptions {
  /** The options do not belong to the search yet. Until they do, the ones that always stay only show below a hit, so nobody takes them back by mistake. */
  readonly isLate?: boolean | undefined;
  /** The values of the options that stay, whatever the person looks for. */
  readonly kept?: readonly string[] | undefined;
  /** What to say when no option fits the search. */
  readonly none: string;
  /** How many options are missing, or why they are. */
  readonly note?: string | undefined;
}

/** The options of a filter that fit what the person looks for, and the ones that it always keeps. `none` is for a filter without any, and `note` stands below the others. */
export const shownOptions = <S>(
  {
    items,
    more,
  }: {
    readonly items: readonly Choice<S>[];
    readonly more?: MoreOptions | undefined;
  },
  { i18n, query }: { readonly i18n: Translator; readonly query: string }
) => {
  const fits = isMatch(query);
  const none = more?.none ?? i18n.text("flags.filter.none");

  const hasHit = Arr.some(items, ({ label }) => fits(label));
  const kept = more?.isLate === true && !hasHit ? [] : (more?.kept ?? []);

  const shown = Arr.filter(
    items,
    ({ label, value }) => fits(label) || Arr.contains(kept, value)
  );

  const note = hasHit ? more?.note : none;

  return {
    none,
    items: shown,
    note: Arr.isReadonlyArrayEmpty(shown) ? undefined : note,
  };
};
