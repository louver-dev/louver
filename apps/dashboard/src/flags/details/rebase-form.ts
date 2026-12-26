import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";

import { rebaseParts } from "../../components/form/rebase-parts.ts";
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
 * Brings a form up to date after a save, which was perhaps the one of the person. Every part that the
 * person did not touch gets the new value, and the others stay. `known` are the forms whose values are
 * no news, as for `rebaseParts`.
 */
export const rebaseForm = (
  form: FlagFormState,
  {
    known,
    now,
  }: {
    readonly known: Arr.NonEmptyReadonlyArray<FlagFormState>;
    readonly now: FlagFormState;
  }
) => {
  const { untouched, ...rebased } = rebaseParts(FormPartSchema.literals, {
    known: Arr.map(known, (version) => FlagForm.parts(version)),
    mine: FlagForm.parts(form),
    now: FlagForm.parts(now),
  });

  return {
    ...rebased,
    form: Arr.reduce(untouched, form, (current, part) =>
      take(current, part, now)
    ),
  };
};
