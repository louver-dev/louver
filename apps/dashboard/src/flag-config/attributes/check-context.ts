import type {
  AttributeValue,
  EvaluationContext,
} from "@louver/core/ruleset/context";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { readValues } from "#dashboard/domain/written-values.ts";

import { CheckFieldSchema, keyAttribute } from "./check-fields.ts";

/** What a person typed into a field. */
export const TypedFieldSchema = Schema.Struct({
  ...CheckFieldSchema.fields,
  text: Schema.String,
});

/** What a person typed into a field, or an empty text. */
export const textIn = (
  typed: readonly (typeof TypedFieldSchema.Type)[],
  { attribute, kind }: typeof CheckFieldSchema.Type
) =>
  Arr.findFirst(
    typed,
    (known) => known.attribute === attribute && known.kind === kind
  ).pipe(
    Option.map(({ text }) => text),
    Option.getOrElse(() => "")
  );

const isFilled = ({ text }: typeof TypedFieldSchema.Type) =>
  Str.isNonEmpty(Str.trim(text));

/**
 * The kinds that need a key before a flag can answer. A kind without any text can stay out, but
 * somebody has to ask, so `user` is missing when everything is empty.
 */
export const kindsWithoutKey = (
  typed: readonly (typeof TypedFieldSchema.Type)[]
) => {
  const filled = Arr.filter(typed, (field) => isFilled(field));

  const known = Arr.flatMap(filled, ({ attribute, kind }) =>
    attribute === keyAttribute ? [kind] : []
  );

  return Arr.isReadonlyArrayEmpty(filled)
    ? ["user"]
    : Arr.difference(Arr.dedupe(Arr.map(filled, ({ kind }) => kind)), known);
};

const readAttribute = (text: string) => {
  const values = readValues(text);
  const [first, ...others] = values;

  return (
    first === undefined || Arr.isReadonlyArrayNonEmpty(others) ? values : first
  ) satisfies AttributeValue;
};

/**
 * The context to ask with. An attribute counts as its value, or as a list when there are commas
 * between several. An empty field is unknown.
 */
export const contextOf = (typed: readonly (typeof TypedFieldSchema.Type)[]) => {
  const filled = Arr.filter(typed, (field) => isFilled(field));

  return Fn.pipe(
    Arr.filter(filled, ({ attribute }) => attribute === keyAttribute),
    Arr.map(({ kind, text: key }) => {
      const attributes = Fn.pipe(
        Arr.filter(
          filled,
          (field) => field.kind === kind && field.attribute !== keyAttribute
        ),
        Arr.map(
          ({ attribute, text }) => [attribute, readAttribute(text)] as const
        ),
        (entries) => Rec.fromEntries(entries)
      );

      return [kind, { ...attributes, key: Str.trim(key) }] as const;
    }),
    (entries) => Rec.fromEntries(entries)
  ) satisfies EvaluationContext;
};
