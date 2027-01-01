import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

import { editable, finish } from "#dashboard/flag-config/editable/config.ts";
import type { EditableConfig } from "#dashboard/flag-config/editable/config.ts";
import { typeAfterSave } from "#dashboard/flag-config/editable/serve-edit.ts";

import { editConfig, fieldOf } from "./config-edit.ts";
import type { ConfigEdit, EditedFlagSchema } from "./config-edit.ts";
import { changesIn, draftOf, isOutdated } from "./draft.ts";
import type { Draft } from "./draft.ts";
import { rebase } from "./rebase.ts";

type FirstVariant = Draft["firstVariant"];

const inOrder = (config: EditableConfig, firstVariant: FirstVariant) =>
  Option.match(firstVariant, {
    onNone: () => config,
    onSome: (first) => ({
      ...config,
      targets: [
        ...Arr.filter(config.targets, ({ variant }) => variant === first),
        ...Arr.filter(config.targets, ({ variant }) => variant !== first),
      ],
    }),
  });

const rebaseInOrder = (
  versions: Parameters<typeof rebase>[0],
  firstVariant: FirstVariant
) => inOrder(rebase(versions), firstVariant);

/** Changes the draft. Everything that a person types into one field is one step for `undoDraft`. */
export const editDraft = (
  draft: Draft,
  edit: typeof ConfigEdit.Type,
  flag: typeof EditedFlagSchema.Type
) => {
  const firstVariant = Option.fromUndefinedOr(flag.firstVariant);
  const config = inOrder(editConfig(draft.config, edit, flag), firstVariant);

  if (Equal.equals(config, draft.config)) {
    return draft;
  }

  const field = fieldOf(draft.config, edit);
  const isSameField = Option.isSome(field) && Equal.equals(field, draft.field);

  return {
    config,
    field,
    firstVariant,
    base: draft.base,
    past: isSameField ? draft.past : [...draft.past, draft.config],
  } satisfies Draft;
};

/** Whether there is a change left that a person can take back. */
export const canUndo = (draft: Draft) =>
  Arr.isReadonlyArrayNonEmpty(draft.past) && changesIn(draft).isChanged;

/** Takes the last change back. */
export const undoDraft = (draft: Draft) =>
  Arr.last(draft.past).pipe(
    Option.map(
      (config) =>
        ({
          ...draft,
          config,
          field: Option.none(),
          past: Arr.dropRight(draft.past, 1),
        }) satisfies Draft
    ),
    Option.getOrElse(() => draft)
  );

const typedAfterSave = (
  config: EditableConfig,
  saved: (typeof CurrentConfigSchema.Type)["config"]
) =>
  ({
    ...config,
    fallthrough: typeAfterSave(config.fallthrough, saved.fallthrough),
    rules: Arr.map(config.rules, (rule) =>
      Arr.findFirst(saved.rules, ({ id }) => id === rule.id).pipe(
        Option.match({
          onNone: () => rule,
          onSome: ({ serve }) => ({
            ...rule,
            serve: typeAfterSave(rule.serve, serve),
          }),
        })
      )
    ),
  }) satisfies EditableConfig;

/**
 * Goes on with a draft after the server saved an earlier state of it as `result`. The text in the field
 * where the person types stays as it is, also if it means the same as the saved one.
 */
export const keepAfterSave = (
  draft: Draft,
  result: typeof CurrentConfigSchema.Type
) => {
  if (!isOutdated(draft, result)) {
    return draft;
  }

  const next = {
    ...draft,
    base: result,
    config: typedAfterSave(draft.config, result.config),
    field: Option.none(),
    past: [],
  } satisfies Draft;

  return changesIn(next).isChanged || Option.isSome(draft.field)
    ? next
    : draftOf(result);
};

const putOnTopOf = Fn.memoize((draft: Draft) =>
  Fn.memoize(
    (current: typeof CurrentConfigSchema.Type) =>
      ({
        ...draftOf(current),
        firstVariant: draft.firstVariant,
        config: typedAfterSave(
          rebaseInOrder(
            {
              base: draft.base.config,
              mine: draft.config,
              theirs: current.config,
            },
            draft.firstVariant
          ),
          current.config
        ),
      }) satisfies Draft
  )
);

/** Puts the changes of a draft on top of `current`, which somebody else has saved. */
export const putOnTop = (
  draft: Draft,
  current: typeof CurrentConfigSchema.Type
) => putOnTopOf(draft)(current);

/**
 * Moves a draft on after a save without an answer, on top of which others may have saved `current`.
 * Nobody knows whether `sent` arrived, so the draft counts from `current` where `sent` changed
 * something. If all of that is still in `current`, the draft is the same as after an answer.
 */
export const countSent = (
  draft: Draft,
  sent: typeof CurrentConfigSchema.Type,
  current: typeof CurrentConfigSchema.Type
) => {
  const { config: base } = draft.base;

  const withoutSent = rebaseInOrder(
    { base: sent.config, mine: editable(base), theirs: current.config },
    draft.firstVariant
  );

  const known = rebaseInOrder(
    {
      base: finish(withoutSent, base),
      mine: editable(current.config),
      theirs: base,
    },
    draft.firstVariant
  );

  return {
    ...draft,
    base: { config: finish(known, base), revision: sent.revision },
  } satisfies Draft;
};
