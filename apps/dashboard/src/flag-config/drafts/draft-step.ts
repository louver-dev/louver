import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as UiSchema from "effect/ui/UiSchema";

import { isSameConfig } from "#dashboard/flag-config/config-changes.ts";
import {
  ConfigEdit,
  EditedFlagSchema,
} from "#dashboard/flag-config/config-edit.ts";
import {
  countSent,
  editDraft,
  putOnTop,
  undoDraft,
} from "#dashboard/flag-config/draft-edit.ts";
import {
  changesIn,
  draftOf,
  isOutdated,
} from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";

import { Outcome, RefusalSchema, isUnsaved } from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";

type CurrentConfig = typeof CurrentConfigSchema.Type;

type Save = DraftEntry["unanswered"][number];

/**
 * What a page can do with a draft.
 *
 * - `BroughtBack`: the person wants the draft again that they discarded last.
 * - `Closed`: the person does not need to see the outcome any more.
 * - `Looked`: the page has loaded a revision.
 * - `TookOver`: the person puts the draft on top of what somebody else saved.
 */
export const DraftStep = UiSchema.TaggedEnum({
  BroughtBack: {},
  Closed: {},
  Discarded: {},
  Edited: { edit: ConfigEdit, flag: EditedFlagSchema },
  Looked: {},
  TookOver: {},
  Undone: {},
});

/** What the server says about a save. */
export const SaveAnswer = UiSchema.TaggedEnum({
  Refused: { refusal: RefusalSchema },
  Saved: { result: CurrentConfigSchema },
});

/** Whether a save can still arrive when the server has `revision`. Each save leads to one revision, so it is over with that one, no matter who saved it. */
export const canArriveAfter =
  (revision: number) =>
  ({ result }: DraftEntry["unanswered"][number]) =>
    result.revision > revision;

const isNeeded = (draft: Draft, newest: CurrentConfig) => {
  if (draft.base.revision >= newest.revision) {
    return (
      draft.base.revision > newest.revision ||
      !Equal.equals(draft.config, draftOf(draft.base).config)
    );
  }

  const { isChanged, unfinished } = changesIn(draft);

  return (
    isChanged &&
    (Arr.isReadonlyArrayNonEmpty(unfinished) ||
      changesIn(putOnTop(draft, newest)).isChanged)
  );
};

const lookUnderOthers = (
  draft: Draft,
  unanswered: DraftEntry["unanswered"],
  newest: CurrentConfig
) =>
  Arr.reduce(
    Arr.filter(
      unanswered,
      ({ result }) =>
        result.revision === draft.base.revision + 1 &&
        result.revision < newest.revision
    ),
    draft,
    (known, { result }) => countSent(known, result, newest)
  );

const settledDraft = (
  { running, unanswered }: DraftEntry,
  draft: Draft,
  newest: CurrentConfig
) => {
  if (Option.isSome(running)) {
    return Option.some(draft);
  }

  const canStillArrive = Arr.some(unanswered, canArriveAfter(newest.revision));

  return Option.some(lookUnderOthers(draft, unanswered, newest)).pipe(
    Option.filter((known) => canStillArrive || isNeeded(known, newest))
  );
};

const isStillTrue = (entry: DraftEntry, newest: CurrentConfig) =>
  Outcome.matchOrElse(
    {
      Refused: () =>
        isUnsaved(entry) &&
        !Option.exists(entry.draft, (draft) => isOutdated(draft, newest)),
      Saved: ({ revision }) => newest.revision <= revision,
    },
    () => true
  );

const settled = (entry: DraftEntry) =>
  Option.match(entry.newest, {
    onNone: () => entry,
    onSome: (newest) => {
      const next = {
        ...entry,
        draft: Option.flatMap(entry.draft, (draft) =>
          settledDraft(entry, draft, newest)
        ),
      } satisfies DraftEntry;

      return {
        ...next,
        outcome: Option.filter(next.outcome, isStillTrue(next, newest)),
      } satisfies DraftEntry;
    },
  });

const onTopOfSaved = (draft: Draft, result: CurrentConfig) => {
  if (!isOutdated(draft, result)) {
    return draft;
  }

  const next = { ...draft, base: result, field: Option.none(), past: [] };

  return changesIn(next).isChanged ? next : draftOf(result);
};

const saved = (entry: DraftEntry, { before, result }: Save) =>
  ({
    ...entry,
    draft: Option.map(entry.draft, (draft) => onTopOfSaved(draft, result)),
    outcome: Option.some(Outcome.Saved({ before, revision: result.revision })),
    running: Option.filter(entry.running, canArriveAfter(result.revision)),
    unanswered: Arr.filter(entry.unanswered, canArriveAfter(result.revision)),
  }) satisfies DraftEntry;

const looked = (entry: DraftEntry, current: CurrentConfig) => {
  const next = {
    ...entry,
    newest: entry.newest.pipe(
      Option.filter(({ revision }) => revision > current.revision),
      Option.orElse(() => Option.some(current))
    ),
  } satisfies DraftEntry;

  return Fn.pipe(
    [...Option.toArray(entry.running), ...entry.unanswered],
    Arr.findFirst(
      ({ result }) =>
        result.revision === current.revision &&
        isSameConfig(result.config, current.config)
    ),
    Option.match({
      onNone: () => next,
      onSome: (own) => saved(next, own),
    }),
    settled
  );
};

const withDraft = (entry: DraftEntry, draft: DraftEntry["draft"]) => ({
  ...entry,
  draft,
  outcome: Option.none(),
});

const startDraft = (entry: DraftEntry, newest: CurrentConfig) =>
  ({
    ...entry,
    draft: Option.some(draftOf(newest)),
    running: Option.none(),
    unanswered: [],
  }) satisfies DraftEntry;

const isLocked = DraftStep.isAnyOf(["Discarded", "TookOver"]);

/**
 * The entry after a step on a page that shows `current`. Nobody can discard a draft or take it over
 * while the server saves it.
 */
export const stepEntry = (
  before: DraftEntry,
  step: typeof DraftStep.Type,
  current: typeof CurrentConfigSchema.Type
) => {
  const entry = looked(before, current);
  const { draft, outcome, running } = entry;
  const newest = Option.getOrElse(entry.newest, () => current);

  if (
    DraftStep.guards.Looked(step) ||
    (Option.isSome(running) && isLocked(step))
  ) {
    return entry;
  }

  const next = DraftStep.match(step, {
    BroughtBack: () =>
      outcome.pipe(
        Option.filter(Outcome.guards.Discarded),
        Option.match({
          onNone: () => entry,
          onSome: ({ draft: known }) =>
            withDraft(
              entry,
              Option.some(
                isOutdated(known, newest) ? putOnTop(known, newest) : known
              )
            ),
        })
      ),
    Closed: () => withDraft(entry, draft),
    Discarded: () => ({
      ...entry,
      draft: Option.map(draft, ({ base }) => draftOf(base)),
      outcome: draft.pipe(
        Option.filter((known) => changesIn(known).isChanged),
        Option.map((known) => Outcome.Discarded({ draft: known }))
      ),
    }),
    Edited: ({ edit, flag }) => {
      const started = Option.isSome(draft) ? entry : startDraft(entry, newest);

      return withDraft(
        started,
        Option.map(started.draft, (known) => editDraft(known, edit, flag))
      );
    },
    Looked: () => entry,
    TookOver: () =>
      withDraft(
        entry,
        Option.map(draft, (known) => putOnTop(known, newest))
      ),
    Undone: () => withDraft(entry, Option.map(draft, undoDraft)),
  });

  return settled(next);
};

/** Starts to save the draft, or nothing while it is not finished, already on its way or outdated. */
export const startSave = (entry: DraftEntry) =>
  entry.draft.pipe(
    Option.filter(
      (draft) =>
        Option.isNone(entry.running) &&
        !Option.exists(entry.newest, (newest) => isOutdated(draft, newest))
    ),
    Option.flatMap((draft) => {
      const { finished, isChanged, unfinished } = changesIn(draft);

      if (!isChanged || Arr.isReadonlyArrayNonEmpty(unfinished)) {
        return Option.none();
      }

      const { config: before, revision } = draft.base;

      return Option.some({
        entry: {
          ...entry,
          outcome: Option.none(),
          running: Option.some({
            before,
            result: { config: finished, revision: revision + 1 },
          }),
        } satisfies DraftEntry,
        request: { config: finished, expectedRevision: revision },
      });
    })
  );

/**
 * The entry after an answer to `request`. An answer says nothing new when the page has already loaded
 * the revision that the save led to, or when the draft has started again since then. A newer save can
 * be on its way by then, also on top of the same revision.
 */
export const answerSave = (
  entry: DraftEntry,
  {
    config,
    expectedRevision,
  }: {
    readonly config: (typeof CurrentConfigSchema.Type)["config"];
    readonly expectedRevision: number;
  },
  answer: typeof SaveAnswer.Type
) =>
  entry.running.pipe(
    Option.filter(({ result }) =>
      Equal.equals(result, { config, revision: expectedRevision + 1 })
    ),
    Option.match({
      onNone: () => entry,
      onSome: (running) =>
        settled(
          SaveAnswer.match(answer, {
            Refused: ({ refusal }) =>
              ({
                ...entry,
                outcome: Option.some(Outcome.Refused({ refusal })),
                running: Option.none(),
                unanswered:
                  refusal === "unavailable"
                    ? [...entry.unanswered, running]
                    : entry.unanswered,
              }) satisfies DraftEntry,
            Saved: ({ result }) =>
              saved(entry, { before: running.before, result }),
          })
        ),
    })
  );
