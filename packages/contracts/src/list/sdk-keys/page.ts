import { firstFound, onlyNames } from "#contracts/list/item-search.ts";
import type { SdkKeySchema } from "#contracts/sdk/key.ts";

const textsOf = onlyNames(
  ({ lastCharacters, name }: typeof SdkKeySchema.Type) => [name, lastCharacters]
);

/**
 * The first `rows` of the `keys` that fit a search, in the order that they have. The search looks at the
 * name and the last four characters. The key with exactly this name or these characters comes first, and
 * then the ones that start with it.
 */
export const sdkKeysPageOf = (
  keys: readonly (typeof SdkKeySchema.Type)[],
  question: { readonly query: string; readonly rows: number }
) => firstFound(keys, question, textsOf);
