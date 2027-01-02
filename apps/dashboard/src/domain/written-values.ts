import type { Scalar } from "@louver/core/ruleset/context";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { groupNeighbours } from "./neighbours.ts";

const QuotedSchema = Schema.fromJsonString(Schema.String);

const hexadecimal = 16;
const escapeDigits = 4;

const showSpace = (character: string) =>
  Str.codePointAt(character, 0).pipe(
    Option.filter(() => /[^\S ]/u.test(character)),
    Option.map((code) => code.toString(hexadecimal)),
    Option.map(Str.padStart(escapeDigits, "0")),
    Option.match({
      onNone: () => character,
      onSome: (digits) => String.raw`\u${digits}`,
    })
  );

const quote = (text: string) =>
  Schema.encodeOption(QuotedSchema)(text).pipe(
    Option.map((quoted) =>
      Arr.join(
        Arr.map(Arr.fromIterable(quoted), (character) => showSpace(character)),
        ""
      )
    ),
    Option.map(Str.replaceAll(/(?<= ) /gu, String.raw`\u0020`)),
    Option.getOrElse(() => text)
  );

const startsQuote = (part: string) => Str.startsWith('"')(Str.trimStart(part));
const endsQuote = (part: string) => Str.endsWith('"')(Str.trimEnd(part));

const decodeQuoted = Schema.decodeOption(QuotedSchema);

const unquote = (text: string) =>
  startsQuote(text) && endsQuote(text) ? decodeQuoted(text) : Option.none();

const withoutSeparator = Str.replace(/[,;]$/u, "");

const isQuoteMark = (text: string) => Str.trim(text) === '"';

const hasUnescapedQuoteAtEnd = (piece: string) =>
  /(?<!\\)(?:\\\\)*"\s*[,;]?$/u.test(piece);

const partsOf = (line: string) => {
  const [{ item: last, open }, parts] = Arr.mapAccum(
    Str.split(line, /(?<=[,;])/u),
    { canClose: true, item: 0, open: "" },
    ({ canClose, item, open: before }, piece) => {
      const written = `${before}${piece}`;
      const isInQuote = Str.isNonEmpty(before) || startsQuote(piece);

      const mayClose =
        canClose &&
        hasUnescapedQuoteAtEnd(piece) &&
        !isQuoteMark(withoutSeparator(written));

      const isOpen =
        isInQuote &&
        !(mayClose && Option.isSome(unquote(withoutSeparator(written))));

      if (isOpen) {
        return [
          { item, canClose: canClose && !mayClose, open: written },
          Option.none(),
        ];
      }

      const text = withoutSeparator(written);

      return Str.endsWith(",")(written)
        ? [
            { canClose, item: item + 1, open: "" },
            Option.some({ item, text, written: text }),
          ]
        : [{ canClose, item, open: "" }, Option.some({ item, text, written })];
    }
  );

  return Arr.append(Arr.getSomes(parts), {
    item: last,
    text: open,
    written: open,
  });
};

const isWithoutSpace = (part: string) =>
  !/\s/u.test(Str.trim(part)) || Option.isSome(unquote(part));

const itemsIn = (line: string) =>
  Arr.flatMap(
    groupNeighbours(partsOf(line), ({ item }) => item),
    ({ items: parts }) =>
      Arr.every(parts, ({ text }) => isWithoutSpace(text))
        ? Arr.map(parts, ({ text }) => text)
        : [
            Arr.join(
              Arr.map(parts, ({ written }) => written),
              ""
            ),
          ]
  );

const itemsOf = (text: string) =>
  Fn.pipe(
    Str.split(text, /[\n\r\t]/u),
    Arr.flatMap((line) => itemsIn(line)),
    Arr.map((word) => Str.trim(word)),
    Arr.filter((word) => Str.isNonEmpty(word))
  );

const hasUnclearSpace = (text: string) => / {2}|[^\S ]/u.test(text);

const needsQuotes = (text: string) =>
  hasUnclearSpace(text) ||
  /(?:^|;)\s*"/u.test(text) ||
  !Equal.equals(itemsOf(text), [text]);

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
