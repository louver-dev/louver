import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import { formatFor } from "./format.ts";
import type { Format } from "./format.ts";
import type { Elements, Parameters } from "./text-parts.ts";
import type { TextKey, Texts } from "./texts.ts";

export type Values<T extends Texts, K extends string> = [
  keyof Parameters<T, K>,
] extends [never]
  ? []
  : [values: Parameters<T, K>];

/** Looks up a text and puts the values in. */
export type Lookup = (
  key: string,
  values?: Readonly<Record<string, number | string>>
) => string;

const lessThanInValue = "\u{E000}";

const guarded = Record.map((value: number | string) =>
  Predicate.isString(value)
    ? Str.replaceAll(value, "<", lessThanInValue)
    : value
);

const emptyElement = /<(?<name>\w+)\/>/gu;
const element = /<(?<name>\w+)>(?<inside>[^<]*)<\/\k<name>>/u;
const partsPerElement = 3;

/** What draws the elements of a text, by their names. */
export type Drawings<A> = Readonly<Record<string, (inside: string) => A>>;

const draw = <A>(text: string, elements: Drawings<A>) =>
  Fn.pipe(
    Str.replaceAll(text, emptyElement, "<$<name>></$<name>>"),
    Str.split(element),
    Arr.map(Str.replaceAll(lessThanInValue, "<")),
    Arr.chunksOf(partsPerElement),
    Arr.flatMap(([before, name = "", inside = ""]) => [
      before,
      Fn.pipe(
        Record.get(elements, name),
        Option.match({
          onNone: () => inside,
          onSome: (drawElement) => drawElement(inside),
        })
      ),
    ]),
    Arr.filter((part) => part !== "")
  );

/** Writes texts, dates and numbers in one language and one time zone. */
export interface Translator<T extends Texts, L extends string> extends Format {
  readonly language: L;

  /**
   * The text of a key as children of an element. `elements` draws each `<name>text</name>` and
   * each `<name/>` in it, so every language can put them where its grammar needs them.
   */
  readonly rich: <K extends TextKey<T>, A>(
    key: K,
    elements: Drawings<A> & Elements<T, K, unknown>,
    ...values: Values<T, K>
  ) => readonly (A | string)[];

  /** The text of a key, with the values for its `{{parameters}}`. */
  readonly text: <K extends TextKey<T>>(
    key: K,
    ...values: Values<T, K>
  ) => string;

  readonly timeZone: string;
}

export const translatorFor = <T extends Texts, L extends string>(options: {
  readonly language: L;
  readonly lookup: Lookup;
  readonly timeZone: string;
}) => {
  const { language, lookup, timeZone } = options;

  const translator: Translator<T, L> = {
    ...formatFor(language, timeZone),
    language,
    rich: (key, elements, ...[values]) =>
      draw(lookup(key, guarded(values ?? {})), elements),
    text: (key, ...[values]) => lookup(key, values),
    timeZone,
  };

  return translator;
};
