import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  changedParts,
  rebaseParts,
  sentParts,
} from "#dashboard/components/form/rebase-parts.ts";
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

const openedParts = (flag: typeof FlagOverviewSchema.Type) =>
  FlagForm.parts(FlagForm.open(flag));

/** What to remember as sent when a person saves `form`. `sent` is what they sent before. */
export const send = (
  {
    base,
    sent,
  }: {
    readonly base: typeof FlagOverviewSchema.Type;
    readonly sent: Option.Option<{
      readonly parts: readonly (typeof FormPartSchema.Type)[];
    }>;
  },
  form: FlagFormState
) => ({
  base,
  form,
  parts: sentParts(FormPartSchema.literals, {
    base: openedParts(base),
    earlier: sent,
    form: FlagForm.parts(form),
  }),
});

/** The parts in `contested` that are still different in the form and on the server. */
export const stillContested = ({
  base,
  contested,
  form,
}: {
  readonly base: typeof FlagOverviewSchema.Type;
  readonly contested: Option.Option<readonly (typeof FormPartSchema.Type)[]>;
  readonly form: FlagFormState;
}) =>
  Option.map(contested, (parts) =>
    changedParts(parts, FlagForm.parts(form), openedParts(base))
  );

/**
 * Brings an open form up to date after a save, which was perhaps the one of the person. Every part
 * that the person did not touch gets the value of `flag`, and the others stay. `contested` then
 * names the parts that somebody else changed too. With `isAnswered`, the server has saved `sent`,
 * perhaps before `flag`. With `isSaved`, it has everything that the person sent, and they changed
 * nothing since. `rebaseParts` has the whole rule.
 */
export const catchUp = <
  Model extends {
    readonly base: typeof FlagOverviewSchema.Type;
    readonly contested: Option.Option<readonly (typeof FormPartSchema.Type)[]>;
    readonly form: FlagFormState;
    readonly sent: Option.Option<{
      readonly base: typeof FlagOverviewSchema.Type;
      readonly form: FlagFormState;
      readonly parts: readonly (typeof FormPartSchema.Type)[];
    }>;
  },
>(
  model: Model,
  flag: typeof FlagOverviewSchema.Type,
  { isAnswered = false }: { readonly isAnswered?: boolean } = {}
) => {
  const { base, contested, form, sent } = model;
  const now = FlagForm.open(flag);

  const { hasArrived, hasNews, isSaved, untouched, ...rebased } = rebaseParts(
    FormPartSchema.literals,
    {
      isAnswered,
      base: openedParts(base),
      form: FlagForm.parts(form),
      sent: Option.map(sent, (save) => ({
        parts: save.parts,
        values: FlagForm.parts(save.form),
      })),
      server: FlagForm.parts(now),
    }
  );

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
      sent: Option.map(sent, (save) =>
        hasArrived ? { base: flag, form: now, parts: [] } : save
      ),
    },
  };
};
