import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const keysAtOnce = 100;

/** How far a person has got in a list of keys: how many to show at most, and what they search. */
export const KeySearchSchema = Schema.Struct({
  count: Schema.Natural,
  query: Schema.String,
});

export type KeySearch = typeof KeySearchSchema.Type;

/** A search for `query`, or the start of the whole list. */
export const searchKeys = (query = "") =>
  ({ count: keysAtOnce, query }) satisfies KeySearch;

export const withMoreKeys = ({ count, query }: KeySearch = searchKeys()) =>
  ({ count: count + keysAtOnce, query }) satisfies KeySearch;

const plain = (text: string) => Str.toLowerCase(Str.trim(text));

const matching = (keys: readonly string[], query: string) => {
  const searched = plain(query);

  return Arr.sortWith(
    Arr.filter(keys, (key) => Str.includes(searched)(plain(key))),
    (key: string) => plain(key) !== searched,
    Order.Boolean
  );
};

/**
 * The part of a list of keys that a person sees. `found` is what fits the search, with the key that
 * is the same first, and `shown` is the start of it. A list that `isLong` needs a search. A short
 * one shows all keys, whatever the search was.
 */
export const listedKeys = (
  keys: readonly string[],
  { count, query }: KeySearch = searchKeys()
) => {
  const isLong = keys.length > keysAtOnce;
  const isSearch = isLong && Str.isNonEmpty(plain(query));
  const found = isSearch ? matching(keys, query) : keys;

  return { found, isLong, isSearch, shown: Arr.take(found, count) };
};

/** The key that a person sees at the place of `key` after it goes away, or else the one before it. */
export const keyBeside = (
  keys: readonly string[],
  key: string,
  search?: KeySearch
) => {
  const place = listedKeys(keys, search).shown.indexOf(key);

  const { shown } = listedKeys(
    Arr.filter(keys, (known) => known !== key),
    search
  );

  return Option.fromUndefinedOr(shown[place] ?? shown[place - 1]);
};
