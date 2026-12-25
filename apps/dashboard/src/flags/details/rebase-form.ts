import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Schema from "effect/Schema";

import { FlagForm } from "../flag-form.ts";
import type { FlagFormState } from "../flag-form.ts";

/** A part of the details of a flag that two people can change at the same time. */
export const FormPartSchema = Schema.Literals([
  "name",
  "description",
  "tags",
  "maintainer",
  "variants",
  "clientSide",
]);

const { Edit } = FlagForm;

const written = ({ variants: { off, on, rows } }: FlagFormState) => ({
  off,
  on,
  rows: Arr.map(rows, ({ id, name, value }) => ({ id, name, value })),
});

const partOf = (form: FlagFormState, part: typeof FormPartSchema.Type) =>
  ({
    clientSide: form.isClientSide,
    description: form.fields.values.description,
    maintainer: form.maintainerId,
    name: form.fields.values.name,
    tags: form.fields.values.tags,
    variants: { kind: form.kind, ...written(form) },
  })[part];

const take = (
  form: FlagFormState,
  part: typeof FormPartSchema.Type,
  from: FlagFormState
) => {
  if (part === "variants") {
    return { ...form, kind: from.kind, variants: from.variants };
  }

  if (part === "clientSide") {
    return { ...form, isClientSide: from.isClientSide };
  }

  return FlagForm.edit(
    part === "maintainer"
      ? Edit.PickedMaintainer({ maintainerId: from.maintainerId })
      : Edit.Typed({ field: part, text: from.fields.values[part] })
  )(form);
};

/**
 * Brings a form up to date after somebody else saved. Every part that the person did not touch gets
 * the new value, and the others stay. `contested` are the ones that both changed, to a different value.
 * Without `hasNews`, the form says already what is saved now.
 */
export const rebaseForm = (
  form: FlagFormState,
  {
    before,
    now,
  }: { readonly before: FlagFormState; readonly now: FlagFormState }
) => {
  const isSame = (
    left: FlagFormState,
    right: FlagFormState,
    part: typeof FormPartSchema.Type
  ) => Equal.equals(partOf(left, part), partOf(right, part));

  const touched = Arr.filter(
    FormPartSchema.literals,
    (part) => !isSame(form, before, part)
  );

  const news = Arr.filter(
    FormPartSchema.literals,
    (part) => !isSame(before, now, part) && !isSame(form, now, part)
  );

  return {
    contested: Arr.intersection(news, touched),
    form: Arr.reduce(Arr.difference(news, touched), form, (current, part) =>
      take(current, part, now)
    ),
    hasNews: Arr.isReadonlyArrayNonEmpty(news),
  };
};
