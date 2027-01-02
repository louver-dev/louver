import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";

import {
  readText,
  readValues,
  writeValue,
  writeValues,
} from "#dashboard/domain/written-values.ts";
import type { AttributeCondition } from "#dashboard/flag-config/editable/condition.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";

import { knownFor } from "./known.ts";
import type { AttributeRef, KnownAttribute } from "./known.ts";

/** The attributes to offer for a condition: what apps describe, what the other conditions of the draft have, and what the saved flag depends on. Those of the same kind come first. */
export const suggestedAttributes = (
  {
    config,
    known,
    used,
  }: {
    readonly config: Pick<EditableConfig, "rules">;
    readonly known: readonly KnownAttribute[];
    readonly used: readonly AttributeRef[];
  },
  condition: AttributeCondition
) => {
  const inDraft = Arr.flatMap(config.rules, ({ conditions }) =>
    Arr.flatMap(conditions, (other) =>
      other.type === "segment" || other === condition
        ? []
        : [{ attribute: readText(other.attribute), kind: other.kind }]
    )
  );

  const all = Arr.fromIterable(
    new Map(
      Arr.map([...known, ...inDraft, ...used], ({ attribute, kind }) => {
        const id = `${kind} ${attribute}`;

        return [id, { attribute, id, kind }];
      })
    ).values()
  );

  const [same, others] = Arr.partition(
    Arr.filter(all, ({ attribute }) => Str.isNonEmpty(attribute)),
    (one) =>
      one.kind === condition.kind ? Result.succeed(one) : Result.fail(one)
  );

  return [...same, ...others];
};

/** The values that apps describe for the attribute of a condition, as a person writes them. There are none for an operator that compares with something else. */
export const valueChoices = (
  known: readonly KnownAttribute[],
  condition: AttributeCondition
) => {
  const picked = new Set(readValues(condition.text));

  return knownFor(known, condition).pipe(
    Option.filter(() => condition.operator === "in"),
    Option.match({
      onNone: () => [],
      onSome: ({ types, values }) => [
        ...(Arr.contains(types, "boolean") ? [true, false] : []),
        ...values,
      ],
    }),
    Arr.map((value) => ({
      isPicked: picked.has(value),
      value: writeValue(value),
    }))
  );
};

/** Adds written values to others, or takes them out if they are there. */
export const toggleValues = (written: string, toggled: string) => {
  const values = readValues(written);
  const [value = ""] = readValues(toggled);

  return writeValues(
    Arr.contains(values, value)
      ? Arr.filter(values, (other) => other !== value)
      : [...values, value]
  );
};
