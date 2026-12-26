import type { Scalar } from "@louver/core/ruleset/context";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const QuotedSchema = Schema.fromJsonString(Schema.String);

const unquote = Schema.decodeOption(QuotedSchema);

const quote = (text: string) =>
  Option.getOrElse(Schema.encodeOption(QuotedSchema)(text), () => text);

const isOpen = (word: string) =>
  Str.startsWith('"')(Str.trimStart(word)) && Option.isNone(unquote(word));

const splitAt = (line: string, separator: string) =>
  Arr.reduce(Str.split(line, separator), Arr.empty<string>(), (items, part) => {
    const last = Arr.last(items).pipe(Option.filter(isOpen));

    return Option.isSome(last)
      ? [...Arr.dropRight(items, 1), `${last.value}${separator}${part}`]
      : [...items, part];
  });

const isWithoutSpace = (part: string) =>
  !/\s/u.test(Str.trim(part)) || Option.isSome(unquote(part));

const splitAtSemicolons = (item: string) => {
  const parts = splitAt(item, ";");

  return Arr.every(parts, (part) => isWithoutSpace(part)) ? parts : [item];
};

const itemsOf = (text: string) =>
  Fn.pipe(
    Str.split(text, /[\n\r\t]/u),
    Arr.flatMap((line) => splitAt(line, ",")),
    Arr.flatMap((item) => splitAtSemicolons(item)),
    Arr.map((word) => Str.trim(word)),
    Arr.filter((word) => Str.isNonEmpty(word))
  );

const needsQuotes = (text: string) =>
  Str.startsWith('"')(text) || !Equal.equals(itemsOf(text), [text]);

const readScalar = (word: string) => {
  if (word === "true" || word === "false") {
    return word === "true";
  }

  const text = Option.getOrElse(unquote(word), () => word);

  return Fn.pipe(
    Num.parse(word),
    Option.filter((number) => Number.isFinite(number) && `${number}` === word),
    Option.getOrElse(() => text)
  ) satisfies Scalar;
};

/**
 * Reads the values that a person wrote with commas between them, or copied from a column or a row of
 * a table. A semicolon separates only what has no space in it, because it also stands in texts such
 * as the name of a browser. A number and `true` or `false` count as such, and a text in quotes stays
 * a text.
 */
export const readValues = (text: string) =>
  Arr.map(itemsOf(text), (word) => readScalar(word));

/** Reads parts of a text, separated like the values for `readValues`. Quotes keep a comma or a space at the edge. */
export const readTexts = (text: string) =>
  Fn.pipe(
    itemsOf(text),
    Arr.map((word) => Option.getOrElse(unquote(word), () => word)),
    Arr.filter((word) => Str.isNonEmpty(word))
  );

/** Reads one text, which can stand in quotes. */
export const readText = (text: string) =>
  Option.getOrElse(unquote(Str.trim(text)), () => Str.trim(text));

/** Writes texts so that `readTexts` finds the same ones again, and `readText` a single one. */
export const writeTexts = (texts: readonly string[]) =>
  Arr.join(
    Arr.map(texts, (text) => (needsQuotes(text) ? quote(text) : text)),
    ", "
  );

/** Writes one value. A text that looks like a number or like `true` gets quotes. */
export const writeValue = (value: Scalar) =>
  Predicate.isString(value) &&
  (needsQuotes(value) || !Predicate.isString(readScalar(value)))
    ? quote(value)
    : `${value}`;

/** Writes values so that `readValues` finds the same ones again. */
export const writeValues = (values: readonly Scalar[]) =>
  Arr.join(
    Arr.map(values, (value) => writeValue(value)),
    ", "
  );
