import { own } from "#core/own.ts";
import { isText } from "#core/scalar.ts";

import type { Check, Place } from "./check.ts";
import { inside, refuse } from "./check.ts";
import { hasKeyForm, isList, isObject } from "./plain.ts";
import { text } from "./values.ts";

export const isFilledText = text(
  "a text of at least 1 character",
  (value) => value !== ""
);

export const isKey = text(
  "a key of 1 to 128 letters, digits, dots, underscores or hyphens that starts with a letter or digit",
  hasKeyForm
);

const areAll = (results: readonly boolean[]) => results.every(Boolean);

const placeIn = (place: Place, name: string) => ({
  ...place,
  at: inside(place.at, name),
});

const refuseObject = (place: Place) => refuse(place, "is not a plain object");

export const list: <Item>(
  check: Check<Item>,
  atLeast?: number
) => Check<readonly Item[]> =
  <Item>(check: Check<Item>, atLeast = 0) =>
  (value, place): value is readonly Item[] => {
    if (!isList(value)) {
      return refuse(place, "is not a list");
    }

    if (value.length < atLeast) {
      return refuse(place, "is empty");
    }

    return areAll(
      Array.from(value, (item, index) =>
        check(item, { ...place, at: `${place.at}[${index}]` })
      )
    );
  };

export const object: <Value>(fields: {
  readonly [Name in keyof Value]-?: Check<Value[Name]>;
}) => Check<Value> =
  <Value>(fields: {
    readonly [Name in keyof Value]-?: Check<Value[Name]>;
  }) =>
  (value, place): value is Value => {
    if (!isObject(value)) {
      return refuseObject(place);
    }

    const values = new Map<string, unknown>(Object.entries(value));

    const known = Object.entries<Check<unknown>>(fields);

    const unknown = [...values.keys()].filter(
      (name) => !Object.hasOwn(fields, name)
    );

    const isKnown =
      (place.allowsUnknownFields === true
        ? !unknown.includes("type")
        : unknown.length === 0) ||
      refuse(
        place,
        `has a property that is not one of ${known.map(([name]) => name).join(", ")}`
      );

    return areAll([
      isKnown,
      ...known.map(([name, check]) =>
        check(values.get(name), placeIn(place, name))
      ),
    ]);
  };

/** An object that has one of several forms. The text in `field` says which one. */
export const formBy: <Value>(
  field: string,
  forms: Readonly<Record<string, Check<Value>>>
) => Check<Value> =
  <Value>(field: string, forms: Readonly<Record<string, Check<Value>>>) =>
  (value, place): value is Value => {
    if (!isObject(value)) {
      return refuseObject(place);
    }

    const name = new Map<string, unknown>(Object.entries(value)).get(field);
    const check = isText(name) ? own(forms, name) : undefined;

    return check === undefined
      ? refuse(
          placeIn(place, field),
          `is not one of ${Object.keys(forms).join(", ")}`
        )
      : check(value, place);
  };

export const byKey: <Value>(
  check: Check<Value>
) => Check<Readonly<Record<string, Value>>> =
  <Value>(check: Check<Value>) =>
  (value, place): value is Readonly<Record<string, Value>> =>
    isObject(value)
      ? areAll(
          Object.entries(value).flatMap(([name, item]) => {
            const entry = placeIn(place, name);

            return [isKey(name, entry), check(item, entry)];
          })
        )
      : refuseObject(place);
