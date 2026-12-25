import type { Scalar } from "@louver/core/ruleset/context";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const needsQuotes = /[,\n\r]|^"|^\s|\s$|^$/u;

const QuotedSchema = Schema.fromJsonString(Schema.String);

const unquote = Schema.decodeOption(QuotedSchema);

const quote = (text: string) =>
  Option.getOrElse(Schema.encodeOption(QuotedSchema)(text), () => text);

const isOpen = (word: string) =>
  Str.startsWith('"')(Str.trimStart(word)) && Option.isNone(unquote(word));

const itemsOfLine = (line: string) =>
  Arr.reduce(Str.split(line, ","), Arr.empty<string>(), (items, part) => {
    const last = Arr.last(items).pipe(Option.filter(isOpen));

    return Option.isSome(last)
      ? [...Arr.dropRight(items, 1), `${last.value},${part}`]
      : [...items, part];
  });

const itemsOf = (text: string) =>
  Fn.pipe(
    Str.split(text, "\n"),
    Arr.flatMap((line) => itemsOfLine(line)),
    Arr.map((word) => Str.trim(word)),
    Arr.filter((word) => Str.isNonEmpty(word))
  );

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

/** Reads the values that a person wrote with commas between them. A number and `true` or `false` count as such, and a text in quotes stays a text. */
export const readValues = (text: string) =>
  Arr.map(itemsOf(text), (word) => readScalar(word));

/** Reads parts of a text with commas between them. Quotes keep a comma or a space at the edge. */
export const readTexts = (text: string) =>
  Fn.pipe(
    itemsOf(text),
    Arr.map((word) => Option.getOrElse(unquote(word), () => word)),
    Arr.filter((word) => Str.isNonEmpty(word))
  );

/** Reads one number. A comma can separate the decimals, too. */
export const readNumber = (text: string) =>
  Fn.pipe(
    Str.trim(text),
    Str.replace(",", "."),
    Num.parse,
    Option.filter((number) => Number.isFinite(number))
  );

/** Writes values so that `readTexts` finds the same ones again. */
export const writeTexts = (texts: readonly string[]) =>
  Arr.join(
    Arr.map(texts, (text) => (needsQuotes.test(text) ? quote(text) : text)),
    ", "
  );

/** Writes one value. A text that looks like a number or like `true` gets quotes. */
export const writeValue = (value: Scalar) =>
  Predicate.isString(value) &&
  (needsQuotes.test(value) || !Predicate.isString(readScalar(value)))
    ? quote(value)
    : `${value}`;

/** Writes values so that `readValues` finds the same ones again. */
export const writeValues = (values: readonly Scalar[]) =>
  Arr.join(
    Arr.map(values, (value) => writeValue(value)),
    ", "
  );
