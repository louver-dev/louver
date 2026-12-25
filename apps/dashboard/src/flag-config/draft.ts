import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as UiSchema from "effect/ui/UiSchema";

import { changesBetween } from "./config-changes.ts";
import {
  ConfigEdit,
  EditedFlagSchema,
  editConfig,
  fieldOf,
} from "./config-edit.ts";
import {
  EditableConfigSchema,
  editable,
  finish,
  unfinishedRules,
} from "./editable-config.ts";
import { rebase } from "./rebase.ts";

type CurrentConfig = typeof CurrentConfigSchema.Type;

export const DraftSchema = Schema.Struct({
  base: CurrentConfigSchema,
  config: EditableConfigSchema,
  field: Schema.Option(Schema.String),
  past: Schema.Array(EditableConfigSchema),
});

/**
 * What a person changed in one environment of a flag and did not save yet. `base` is the revision
 * that the person saw, `past` is what "undo" goes back to, and `field` is where the person types.
 */
export type Draft = typeof DraftSchema.Type;

/**
 * What can happen to a draft. `current` is the newest revision that the page has loaded.
 *
 * - `Arrived`: the page has loaded a revision.
 * - `BroughtBack`: the person wants a discarded draft again.
 * - `Saved`: the server has saved the draft as the revision `result`.
 * - `TookOver`: the person puts the draft on top of what somebody else saved.
 */
export const DraftStep = UiSchema.TaggedEnum({
  Arrived: { current: CurrentConfigSchema },
  BroughtBack: { draft: DraftSchema },
  Discarded: { current: CurrentConfigSchema },
  Edited: {
    current: CurrentConfigSchema,
    edit: ConfigEdit,
    flag: EditedFlagSchema,
  },
  Saved: { result: CurrentConfigSchema },
  TookOver: { current: CurrentConfigSchema },
  Undone: {},
});

const startAt = (base: CurrentConfig) =>
  ({
    base,
    config: editable(base.config),
    field: Option.none(),
    past: [],
  }) satisfies Draft;

/** What a draft changes in the revision that it is based on, and which rules are not finished. */
export const changesIn = ({ base, config }: Draft) => {
  const finished = finish(config, base.config);
  const unfinished = unfinishedRules(config);
  const changes = changesBetween(base.config, finished);

  return {
    changes,
    finished,
    unfinished,
    isChanged: changes.length + unfinished.length > 0,
  };
};

/** Whether `current` is newer than the revision that the draft is based on. */
export const isOutdated = (
  draft: Draft,
  current: typeof CurrentConfigSchema.Type
) => draft.base.revision < current.revision;

const isSettled = (draft: Draft, current: CurrentConfig) => {
  if (current.revision < draft.base.revision) {
    return false;
  }

  const { finished, isChanged, unfinished } = changesIn(draft);

  return (
    !isChanged ||
    (unfinished.length === 0 &&
      changesBetween(current.config, finished).length === 0)
  );
};

const unlessSettled = (draft: Draft, current: CurrentConfig) =>
  isSettled(draft, current) ? Option.none() : Option.some(draft);

const edited = (
  draft: Draft,
  { edit, flag }: Omit<typeof DraftStep.cases.Edited.Type, "_tag" | "current">
) => {
  const field = fieldOf(edit);
  const isSameField = Option.isSome(field) && Equal.equals(field, draft.field);

  return {
    field,
    base: draft.base,
    config: editConfig(draft.config, edit, flag),
    past: isSameField ? draft.past : [...draft.past, draft.config],
  } satisfies Draft;
};

const undone = (draft: Draft) =>
  Arr.last(draft.past).pipe(
    Option.map((config) => ({
      ...draft,
      config,
      field: Option.none(),
      past: Arr.dropRight(draft.past, 1),
    })),
    Option.getOrElse(() => draft)
  );

const takenOver = ({ base, config }: Draft, current: CurrentConfig) => ({
  ...startAt(current),
  config: rebase({
    base: base.config,
    mine: config,
    theirs: current.config,
  }),
});

/**
 * The draft after a step, or nothing when the page shows the saved configuration again. A draft
 * stays after it was saved until the page has loaded that revision, so the page never goes back to
 * an older one.
 */
export const stepDraft = (
  draft: Option.Option<Draft>,
  step: typeof DraftStep.Type
) =>
  DraftStep.match(step, {
    Arrived: ({ current }) =>
      Option.flatMap(draft, (known) => unlessSettled(known, current)),
    BroughtBack: (discarded) =>
      Option.filter(draft, (known) => changesIn(known).isChanged).pipe(
        Option.orElse(() => Option.some(discarded.draft))
      ),
    Discarded: ({ current }) =>
      Option.flatMap(draft, ({ base }) =>
        unlessSettled(startAt(base), current)
      ),
    Edited: ({ current, ...change }) =>
      Option.some(
        edited(
          Option.getOrElse(draft, () => startAt(current)),
          change
        )
      ),
    Saved: ({ result }) =>
      Option.map(draft, (known) =>
        isOutdated(known, result)
          ? { ...known, base: result, field: Option.none(), past: [] }
          : known
      ),
    TookOver: ({ current }) =>
      Option.flatMap(draft, (known) =>
        unlessSettled(takenOver(known, current), current)
      ),
    Undone: () => Option.map(draft, undone),
  });
