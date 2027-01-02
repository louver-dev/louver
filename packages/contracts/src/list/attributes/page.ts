import * as Arr from "effect/Array";
import * as Fn from "effect/Function";

import { firstFound } from "#contracts/list/item-search.ts";
import { plain } from "#contracts/list/search.ts";

import type { ListedAttributeSchema } from "./answer.ts";

type ListedAttribute = typeof ListedAttributeSchema.Type;

const textsOf = Fn.memoize(({ attribute, kind, values }: ListedAttribute) => {
  const names = [plain(attribute)];

  return {
    all: [...names, ...Arr.map([kind, ...values], (text) => plain(text))],
    names,
  };
});

/**
 * The first `rows` of the `attributes` that fit a search, in the order that they have. The search looks
 * at the name, the kind and the values. The attribute with exactly this name comes first, and then the
 * ones with a name that starts with it.
 */
export const attributesPageOf = (
  attributes: readonly (typeof ListedAttributeSchema.Type)[],
  question: { readonly query: string; readonly rows: number }
) => firstFound(attributes, question, textsOf);
