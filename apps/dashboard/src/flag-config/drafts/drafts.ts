import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { TargetSchema } from "#dashboard/flag-config/targets/targets.ts";
import { TabEvent, hearTab } from "#dashboard/session/tab-events.ts";
import { warnBeforeLeaving } from "#dashboard/session/warn-before-leaving.ts";

import {
  AllDraftsSchema,
  DraftPlaceSchema,
  isAbout,
  keyOf,
  shelfOf,
} from "./all-drafts.ts";
import type { DraftPlace } from "./all-drafts.ts";
import { emptyEntry, hasChange } from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "./draft-step.ts";
import { loadAfter, saveDraft } from "./save-draft.ts";

/**
 * What a page can ask for. `place` is an environment of a flag or of a segment, `flagKey` is the key
 * of either, and `current` is the newest revision that the page has loaded.
 *
 * - `CompletedSaveDraft`: the server has answered to a save.
 * - `ForgotDrafts`: the session is over. Throws all drafts away, and opens `href` after that.
 * - `LostSubject`: throws the drafts of a flag, a segment, an environment or a project away, because the person deleted it.
 * - `PressedSave`: saves the draft. A page can close meanwhile.
 * - `SteppedDraft`: changes the draft.
 * - `TypedTarget`: keeps what the form for new exceptions or members has, first when it opens, and nothing once it closes.
 */
export const DraftsMessage = UiSchema.TaggedEnum({
  CompletedSaveDraft: {
    answer: SaveAnswer,
    place: DraftPlaceSchema,
    request: Schema.Struct({
      config: CurrentConfigSchema.fields.config,
      expectedRevision: Schema.Natural,
    }),
  },
  ForgotDrafts: { href: Schema.String },
  LostSubject: {
    id: Schema.Union([
      FlagConfigRefSchema.fields.environmentId,
      FlagConfigRefSchema.fields.flagId,
      FlagConfigRefSchema.fields.projectId,
      SegmentConfigRefSchema.fields.segmentId,
    ]),
  },
  PressedSave: { place: DraftPlaceSchema },
  SteppedDraft: {
    current: CurrentConfigSchema,
    flagKey: Schema.String,
    place: DraftPlaceSchema,
    step: DraftStep,
  },
  TypedTarget: {
    place: DraftPlaceSchema,
    target: Schema.Option(TargetSchema),
  },
});

/** The draft of a place and what happened to the last one. */
export const entryAt = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) =>
  Rec.get(drafts.entries, keyOf(place)).pipe(
    Option.getOrElse(() => emptyEntry)
  );

const changeAt = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace,
  change: (entry: DraftEntry) => DraftEntry
) => Rec.set(drafts.entries, keyOf(place), change(entryAt(drafts, place)));

/** Whether the person has changes in this place that they can save. */
export const hasDraft = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) => hasChange(entryAt(drafts, place));

const isUnsaved = (entry: DraftEntry) =>
  hasChange(entry) ||
  (Option.isSome(entry.draft) &&
    (Option.isSome(entry.running) ||
      Arr.isReadonlyArrayNonEmpty(entry.unanswered)));

const isFilled = ({
  now,
  start,
}: (typeof AllDraftsSchema.Type)["newTargets"][string]) =>
  !Equal.equals(now, start);

/** Whether the end of the session would lose something anywhere: a change, one that the person took back while the server can still save it, or new exceptions or members that they did not add. */
export const hasDrafts = ({
  entries,
  newTargets,
}: typeof AllDraftsSchema.Type) =>
  Rec.some(entries, isUnsaved) || Rec.some(newTargets, isFilled);

/** Whether the person has changes, or filled in new exceptions or members, that they can save for a flag, or for a segment with `shelf: "segments"`. */
export const hasDraftFor = (
  { entries, newTargets }: typeof AllDraftsSchema.Type,
  {
    flagKey,
    projectId,
    shelf = "flags",
  }: {
    readonly flagKey: string;
    readonly projectId: string;
    readonly shelf?: "flags" | "segments";
  }
) =>
  Rec.some(
    entries,
    (entry, place) =>
      (hasChange(entry) ||
        Option.exists(Rec.get(newTargets, place), isFilled)) &&
      entry.flagKey === flagKey &&
      Str.startsWith(shelfOf(projectId, shelf))(place)
  );

const nothing = { entries: {}, newTargets: {} };

const hearDeleted = hearTab(
  TabEvent.isAnyOf(["Deleted", "LeftProject"]),
  ({ id }) => DraftsMessage.LostSubject({ id })
);

/**
 * Keeps the drafts of all flags and segments, and saves them. They survive a change of the page, a
 * lost connection and the end of the session, but only in the memory of this tab, because they can have
 * keys of real users. So the tab asks before it closes or loads again.
 */
export const Drafts = Component.define({
  message: DraftsMessage,
  model: AllDraftsSchema,
  name: "Drafts",
  restore: false,
  shares: {
    receives: [
      "ForgotDrafts",
      "LostSubject",
      "PressedSave",
      "SteppedDraft",
      "TypedTarget",
    ],
    value: ({ model }) => model,
  },
}).make({
  init: () => nothing,
  subscriptions: ({ model }) => [
    hearDeleted,
    hasDrafts(model) && warnBeforeLeaving,
  ],
  update: {
    CompletedSaveDraft: (state, { answer, place, request }) =>
      state
        .evolve({
          entries: changeAt(state.model, place, (entry) =>
            answerSave(entry, request, answer)
          ),
        })
        .run(...loadAfter(place, answer)),

    ForgotDrafts: (state, { href }) =>
      state
        .evolve(nothing)
        .run(Router.Load.make({ href }).pipe(Command.asNoop)),

    LostSubject: (state, { id }) => {
      const { entries, newTargets } = state.model;

      return state.evolve({
        entries: Rec.filter(entries, (_entry, place) => !isAbout(place, id)),
        newTargets: Rec.filter(
          newTargets,
          (_target, place) => !isAbout(place, id)
        ),
      });
    },

    PressedSave: (state, { place }) =>
      Option.match(startSave(entryAt(state.model, place)), {
        onNone: () => state.model,
        onSome: ({ entry, request }) =>
          state
            .evolve({ entries: changeAt(state.model, place, () => entry) })
            .run(
              Command.map(saveDraft(place, request), (answer) =>
                DraftsMessage.CompletedSaveDraft({ answer, place, request })
              )
            ),
      }),

    SteppedDraft: (state, { current, flagKey, place, step }) =>
      state.evolve({
        entries: changeAt(state.model, place, (entry) =>
          stepEntry({ ...entry, flagKey }, step, current)
        ),
      }),

    TypedTarget: (state, { place, target }) =>
      state.evolve({
        newTargets: Option.match(target, {
          onNone: () => Rec.remove(state.model.newTargets, keyOf(place)),
          onSome: (now) =>
            Rec.set(state.model.newTargets, keyOf(place), {
              now,
              start: Rec.get(state.model.newTargets, keyOf(place)).pipe(
                Option.match({
                  onNone: () => now,
                  onSome: ({ start }) => start,
                })
              ),
            }),
        }),
      }),
  },
});
