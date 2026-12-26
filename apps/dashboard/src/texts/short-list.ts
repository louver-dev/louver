import * as Arr from "effect/Array";

import type { Translator } from "./i18n.ts";

/** How many values a sentence names before "or 5 more". */
export const namedValues = 8;

/** Whether a sentence names only the first of the values. */
export const isShortened = (values: readonly string[], limit = namedValues) =>
  values.length > limit + 1;

/** The first values up to the `limit`, and then how many more there are. */
export const shorten = (
  values: readonly string[],
  {
    i18n,
    limit = Infinity,
  }: { readonly i18n: Translator; readonly limit?: number }
) =>
  isShortened(values, limit)
    ? [
        ...Arr.take(values, limit),
        i18n.text("condition.more", { count: values.length - limit }),
      ]
    : values;
