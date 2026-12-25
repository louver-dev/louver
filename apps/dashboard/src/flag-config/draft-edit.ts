import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import { editConfig, fieldOf } from "./config-edit.ts";
import type { ConfigEdit, EditedFlagSchema } from "./config-edit.ts";
import { changesIn, draftOf } from "./draft.ts";
import type { Draft } from "./draft.ts";
import { editable } from "./editable/config.ts";
import { rebase } from "./rebase.ts";

/** Changes the draft. Everything that a person types into one field is one step for `undoDraft`. */
export const editDraft = (
  draft: Draft,
  edit: typeof ConfigEdit.Type,
  flag: typeof EditedFlagSchema.Type
) => {
  const config = editConfig(draft.config, edit, flag);

  if (Equal.equals(config, draft.config)) {
    return draft;
  }

  const field = fieldOf(draft.config, edit);
  const isSameField = Option.isSome(field) && Equal.equals(field, draft.field);

  return {
    config,
    field,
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
          config,
          base: draft.base,
          field: Option.none(),
          past: Arr.dropRight(draft.past, 1),
        }) satisfies Draft
    ),
    Option.getOrElse(() => draft)
  );

/** Puts the changes of a draft on top of `current`, which somebody else has saved. */
export const putOnTop = (
  { base, config }: Draft,
  current: typeof CurrentConfigSchema.Type
) =>
  ({
    ...draftOf(current),
    config: rebase({
      base: base.config,
      mine: config,
      theirs: current.config,
    }),
  }) satisfies Draft;

/**
 * Compares a draft with `sent` as well, which the person sent and changed afterwards. Whatever is
 * different there counts as a change, so it is not lost when the server has saved `sent`.
 */
export const countSent = (
  draft: Draft,
  sent: typeof CurrentConfigSchema.Type
) => {
  const mine = changesIn(draft).finished;

  const { finished } = changesIn(
    putOnTop(
      { ...draftOf({ ...sent, config: mine }), config: editable(sent.config) },
      draft.base
    )
  );

  return {
    ...draft,
    base: { config: finished, revision: sent.revision },
  } satisfies Draft;
};
