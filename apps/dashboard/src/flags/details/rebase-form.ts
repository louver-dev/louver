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
 * no news: the one that the person opened first, and the one that they sent. `contested` are the parts
 * that the person and somebody else changed, to a different value. With `isSaved`, the form says what
 * is saved now.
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
  const mine = FlagForm.parts(form);
  const saved = FlagForm.parts(now);
  const before = FlagForm.parts(Arr.headNonEmpty(known));

  const changed = Arr.filter(
    FormPartSchema.literals,
    (part) => !Equal.equals(mine[part], saved[part])
  );

  const news = Arr.filter(
    changed,
    (part) =>
      !Arr.some(known, (version) =>
        Equal.equals(FlagForm.parts(version)[part], saved[part])
      )
  );

  const untouched = Arr.filter(news, (part) =>
    Equal.equals(mine[part], before[part])
  );

  return {
    contested: Arr.difference(news, untouched),
    form: Arr.reduce(untouched, form, (current, part) =>
      take(current, part, now)
    ),
    hasNews: Arr.isReadonlyArrayNonEmpty(news),
    isSaved: changed.length === untouched.length,
  };
};
