import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Str from "effect/String";

/** The form in which a search compares texts: without upper case and accents, and with a space for each hyphen and underscore. */
export const plain = Fn.flow(
  Str.toLowerCase,
  Str.normalize("NFD"),
  Str.replaceAll(/\p{Mark}/gu, ""),
  Str.replaceAll("ß", "ss"),
  Str.replaceAll(/[-_]/gu, " ")
);

/** The words of a search, each in its `plain` form. */
export const wordsOf = Fn.flow(
  plain,
  Str.split(/\s+/u),
  Arr.filter((word) => Str.isNonEmpty(word))
);
