import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { rebaseParts } from "#dashboard/components/form/rebase-parts.ts";
import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";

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
 * Brings an open form up to date after a save, which was perhaps the one of the person. Every part
 * that the person did not touch gets the value of `flag`, and the others stay. `contested` then
 * names the parts that somebody else changed too. The values that the form began with, and the ones
 * in `sent`, are no news.
 */
export const catchUp = <
  Model extends {
    readonly base: typeof FlagOverviewSchema.Type;
    readonly contested: Option.Option<readonly (typeof FormPartSchema.Type)[]>;
    readonly form: FlagFormState;
    readonly sent: Option.Option<{ readonly form: FlagFormState }>;
  },
>(
  model: Model,
  flag: typeof FlagOverviewSchema.Type
) => {
  const { base, contested, form, sent } = model;
  const now = FlagForm.open(flag);

  const known = [
    FlagForm.open(base),
    ...sent.pipe(
      Option.map((save) => save.form),
      Option.toArray
    ),
  ] as const;

  const { untouched, ...rebased } = rebaseParts(FormPartSchema.literals, {
    known: Arr.map(known, (version) => FlagForm.parts(version)),
    mine: FlagForm.parts(form),
    now: FlagForm.parts(now),
  });

  const { hasNews, isSaved } = rebased;

  return {
    hasNews,
    isSaved,
    model: {
      ...model,
      base: flag,
      contested: hasNews
        ? Option.some(
            Arr.union(
              Option.getOrElse(contested, () => []),
              rebased.contested
            )
          )
        : contested,
      form: Arr.reduce(untouched, form, (current, part) =>
        take(current, part, now)
      ),
    },
  };
};
