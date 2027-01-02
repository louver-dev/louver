import type { Scalar } from "@louver/core/ruleset/context";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Str from "effect/String";

import {
  readText,
  readValues,
  writeTexts,
} from "#dashboard/domain/written-values.ts";
import { keyAttribute } from "#dashboard/flag-config/attributes/check-fields.ts";
import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";

import { attributeName, knownFor, takesOperator } from "./known.ts";
import type { KnownAttribute } from "./known.ts";

/** Why a condition does not fit what apps describe. With `quotes`, the values fit as soon as they are texts, and not numbers or `true` and `false`. With `operator`, it compares a text with a number, or the other way round. */
export type UnknownPart =
  | { readonly name: string; readonly type: "attribute" | "operator" }
  | {
      readonly name: string;
      readonly type: "quotes" | "values";
      readonly values: readonly Scalar[];
    };

const hasText = ({ types, values }: KnownAttribute, text: string) =>
  Arr.contains(types, "text") || Arr.contains(values, text);

const fits = (known: KnownAttribute, value: Scalar) => {
  if (Predicate.isString(value)) {
    return hasText(known, value);
  }

  return Arr.contains(
    known.types,
    Predicate.isNumber(value) ? "number" : "boolean"
  );
};

const isStartOf = (typed: string, texts: readonly string[]) =>
  Arr.some(texts, (text) => text !== typed && Str.startsWith(typed)(text));

const isStartOfName = (known: readonly KnownAttribute[], typed: string) =>
  isStartOf(
    typed,
    Arr.flatMap(known, ({ attribute, kind }) => [
      attribute,
      `${kind}.${attribute}`,
    ])
  );

const isStartOfKind = (known: readonly KnownAttribute[], typed: string) =>
  isStartOf(
    typed,
    Arr.map(known, ({ kind }) => kind)
  );

const withEscapes = Str.replaceAll(/["\\]/gu, String.raw`\$&`);

const isStartOfValue = ({ types, values }: KnownAttribute, typed: string) => {
  const texts = [
    ...values,
    ...(Arr.contains(types, "boolean") ? ["true", "false"] : []),
  ];

  return (
    isStartOf(typed, [
      ...texts,
      ...Arr.map(values, (text) => `"${withEscapes(text)}"`),
      ...Arr.map(values, (text) => writeTexts([text])),
    ]) ||
    (Arr.contains(types, "number") && /^-?(?:\d+\.0*)?$/u.test(typed))
  );
};

const finishedValues = (known: KnownAttribute, written: string) => {
  const values = readValues(written);
  const isLastFinished = readValues(`${written}x`).length > values.length;

  return Arr.last(values).pipe(
    Option.filter(
      (last) => !isLastFinished && isStartOfValue(known, `${last}`)
    ),
    Option.match({
      onNone: () => values,
      onSome: () => Arr.dropRight(values, 1),
    })
  );
};

const unknownValues = (known: KnownAttribute, written: readonly Scalar[]) => {
  const values = Arr.filter(written, (value) => !fits(known, value));

  const needQuotes = Arr.filter(
    values,
    (value) => !Predicate.isString(value) && hasText(known, `${value}`)
  );

  const name = attributeName(known);

  return Arr.isReadonlyArrayEmpty(needQuotes)
    ? Option.some<UnknownPart>({ type: "values", name, values }).pipe(
        Option.filter(() => Arr.isReadonlyArrayNonEmpty(values))
      )
    : Option.some<UnknownPart>({ name, type: "quotes", values: needQuotes });
};

const isUnfinished = (
  known: readonly KnownAttribute[],
  { attribute, kind }: Pick<KnownAttribute, "attribute" | "kind">,
  typing: string | undefined
) =>
  (typing === "attribute" && isStartOfName(known, attribute)) ||
  (typing === "kind" && isStartOfKind(known, kind));

/** Finds what a condition asks for although no app describes it. It finds nothing in a project without any described attribute, in a condition without an attribute, and for the key, which everybody has. `typing` is the field that the person types in: what they can still finish there does not count. */
export const unknownPart = (
  known: readonly KnownAttribute[],
  condition: EditableCondition,
  typing?: "attribute" | "kind" | "value"
) => {
  if (condition.type === "segment" || Arr.isReadonlyArrayEmpty(known)) {
    return Option.none();
  }

  const { kind, operator, text } = condition;
  const attribute = readText(condition.attribute);

  if (
    Str.isEmpty(attribute) ||
    attribute === keyAttribute ||
    isUnfinished(known, { attribute, kind }, typing)
  ) {
    return Option.none();
  }

  return Option.match(knownFor(known, condition), {
    onNone: () =>
      Option.some<UnknownPart>({
        name: attributeName({ attribute, kind }),
        type: "attribute",
      }),
    onSome: (found) => {
      if (operator === "in") {
        return unknownValues(
          found,
          typing === "value" ? finishedValues(found, text) : readValues(text)
        );
      }

      return takesOperator(found, operator)
        ? Option.none()
        : Option.some<UnknownPart>({
            name: attributeName(found),
            type: "operator",
          });
    },
  });
};
