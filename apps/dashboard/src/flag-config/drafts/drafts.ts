import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import {
  ForgetDrafts,
  KeepDrafts,
  keptDrafts,
} from "#dashboard/flag-config/drafts/stored/draft-storage.ts";
import { SignOutSchema } from "#dashboard/flag-config/drafts/stored/draft-text.ts";
import { TabEvent, hearTab } from "#dashboard/session/tab-events.ts";
import { warnBeforeLeaving } from "#dashboard/session/warn-before-leaving.ts";

import { DraftPlaceSchema, isAbout, keyOf, shelfOf } from "./all-drafts.ts";
import type { AllDraftsSchema, DraftPlace } from "./all-drafts.ts";
import { emptyEntry, isUnsaved } from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "./draft-step.ts";
import {
  KeptDraftsSchema,
  hearChecked,
  hearStored,
  isAtRisk,
  unwritten,
} from "./kept-drafts.ts";
import { loadAfter, saveDraft } from "./save-draft.ts";

/**
 * What a page can ask for. `place` is an environment of a flag or of a segment, `flagKey` is the key
 * of either, and `current` is the newest revision that the page has loaded.
 *
 * - `CompletedSaveDraft`: the server has answered to a save.
 * - `CheckedPlaces`: the server has told this tab which of the `checked` places exist. The drafts of all others among them are out of sight until it finds them again. Other tabs do not hear of it.
 * - `ForgotDrafts`: the session is over. Throws all drafts away, and opens `href` after that. With a `signOut`, the browser keeps what another tab has changed since then.
 * - `CompletedForgetDrafts`: the browser has nothing more to throw away, so the page can leave for `href`.
 * - `CompletedKeepDrafts`: the browser keeps these places like this.
 * - `LostSubject`: throws the drafts of a flag, a segment, an environment or a project away, because the person deleted it.
 * - `SignedIn`: the server says that this person is signed in.
 * - `PressedSave`: saves the draft. A page can close meanwhile.
 * - `RestoredDrafts`: what the browser keeps for this person now.
 * - `SteppedDraft`: changes the draft.
 */
export const DraftsMessage = UiSchema.TaggedEnum({
  CheckedPlaces: {
    checked: Schema.Array(DraftPlaceSchema),
    existing: Schema.Array(DraftPlaceSchema),
  },
  CompletedForgetDrafts: { href: Schema.String },
  CompletedKeepDrafts: {
    drafts: Schema.Record(
      Schema.String,
      KeptDraftsSchema.fields.stored.value.pipe(Schema.Option)
    ),
  },
  CompletedSaveDraft: {
    answer: SaveAnswer,
    place: DraftPlaceSchema,
    request: Schema.Struct({
      config: CurrentConfigSchema.fields.config,
      expectedRevision: Schema.Natural,
    }),
  },
  ForgotDrafts: { href: Schema.String, signOut: Schema.Option(SignOutSchema) },
  LostSubject: {
    id: Schema.Union([
      FlagConfigRefSchema.fields.environmentId,
      FlagConfigRefSchema.fields.flagId,
      FlagConfigRefSchema.fields.projectId,
      SegmentConfigRefSchema.fields.segmentId,
    ]),
  },
  PressedSave: { place: DraftPlaceSchema },
  RestoredDrafts: { drafts: KeptDraftsSchema.fields.stored },
  SignedIn: { userId: UserSchema.fields.id },
  SteppedDraft: {
    current: CurrentConfigSchema,
    flagKey: Schema.String,
    place: DraftPlaceSchema,
    step: DraftStep,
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

/** Whether the person changed something in this place and did not save it. */
export const hasDraft = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) => isUnsaved(entryAt(drafts, place));

/** Whether there is a draft that the person can still need. That is every one, except where the server has told this tab that the flag, the segment or the environment is gone. */
export const hasDrafts = (drafts: typeof AllDraftsSchema.Type) =>
  Rec.some(drafts.entries, (entry) => !entry.isMissing && isUnsaved(entry));

/** Whether somebody deleted a flag for which the person had a draft, or a segment with `shelf: "segments"`. */
export const hasLostDraft = (
  drafts: typeof AllDraftsSchema.Type,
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
    drafts.entries,
    (entry, place) =>
      entry.isMissing &&
      isUnsaved(entry) &&
      entry.flagKey === flagKey &&
      Str.startsWith(shelfOf(projectId, shelf))(place)
  );

const hearDeleted = hearTab(
  TabEvent.isAnyOf(["Deleted", "LeftProject"]),
  ({ id }) => DraftsMessage.LostSubject({ id })
);

const Definition = Component.define({
  message: DraftsMessage,
  model: KeptDraftsSchema,
  name: "Drafts",
  restore: false,
  shares: {
    receives: [
      "CheckedPlaces",
      "ForgotDrafts",
      "LostSubject",
      "PressedSave",
      "SignedIn",
      "SteppedDraft",
    ],
    value: ({ model: { entries, isRestored } }) => ({ entries, isRestored }),
  },
});

const keep = Definition.update((state) => {
  const { entries, isRestored, stored, userId } = state.model;
  const drafts = unwritten({ entries, stored });

  return state.run(
    ...userId.pipe(
      Option.filter(() => isRestored && !Rec.isEmptyReadonlyRecord(drafts)),
      Option.map((owner) =>
        KeepDrafts.make({ drafts, userId: owner }).pipe(
          Command.map((kept) =>
            DraftsMessage.CompletedKeepDrafts({ drafts: kept })
          )
        )
      ),
      Option.toArray
    )
  );
});

/**
 * Keeps the drafts of all flags and segments, and saves them. They survive a change of the page, a
 * lost connection, the end of the session, a reload and a closed tab, because the browser keeps them
 * for 30 days. All tabs show the same draft of a place. If the browser cannot keep a draft, it asks
 * before the tab closes.
 */
export const Drafts = Definition.make({
  init: () => ({
    entries: {},
    isRestored: false,
    stored: {},
    userId: Option.none(),
  }),
  subscriptions: ({ model }) => [
    hearDeleted,
    Option.isSome(model.userId) &&
      keptDrafts(model.userId.value, (drafts) =>
        DraftsMessage.RestoredDrafts({ drafts })
      ),
    isAtRisk(model) && warnBeforeLeaving,
  ],
  update: {
    CheckedPlaces: (state, { checked, existing }) =>
      state.evolve({
        entries: hearChecked(state.model.entries, {
          checked: Arr.map(checked, (place) => keyOf(place)),
          existing: Arr.map(existing, (place) => keyOf(place)),
        }),
      }),

    CompletedForgetDrafts: (state, { href }) =>
      state.run(Router.Load.make({ href }).pipe(Command.asNoop)),

    CompletedKeepDrafts: (state, { drafts }) =>
      state.evolve({
        stored: (stored) => ({
          ...Rec.filter(stored, (_draft, place) => !Rec.has(drafts, place)),
          ...Rec.getSomes(drafts),
        }),
      }),

    CompletedSaveDraft: (state, { answer, place, request }) => {
      const entries = changeAt(state.model, place, (entry) =>
        answerSave(entry, request, answer)
      );

      return state
        .combine(() => state.evolve({ entries }), keep)
        .run(...loadAfter(place, answer));
    },

    ForgotDrafts: (state, { href, signOut }) =>
      state
        .evolve({ entries: {}, stored: {} })
        .run(
          ForgetDrafts.make({ signOut, userId: state.model.userId }).pipe(
            Command.map(() => DraftsMessage.CompletedForgetDrafts({ href }))
          )
        ),

    LostSubject: (state, { id }) => {
      const entries = Rec.filter(
        state.model.entries,
        (_entry, place) => !isAbout(place, id)
      );

      return state.combine(() => state.evolve({ entries }), keep);
    },

    PressedSave: (state, { place }) =>
      Option.match(startSave(entryAt(state.model, place)), {
        onNone: () => state.model,
        onSome: ({ entry, request }) => {
          const entries = changeAt(state.model, place, () => entry);

          const save = Command.map(saveDraft(place, request), (answer) =>
            DraftsMessage.CompletedSaveDraft({ answer, place, request })
          );

          return state.combine(() => state.evolve({ entries }), keep).run(save);
        },
      }),

    RestoredDrafts: (state, { drafts }) => {
      const entries = hearStored(state.model, drafts);

      return state.combine(
        () => state.evolve({ entries, isRestored: true, stored: drafts }),
        keep
      );
    },

    SignedIn: (state, { userId }) =>
      state.evolve({ userId: Option.some(userId) }),

    SteppedDraft: (state, { current, flagKey, place, step }) => {
      const entries = changeAt(state.model, place, (entry) =>
        stepEntry({ ...entry, flagKey }, step, current)
      );

      return state.combine(() => state.evolve({ entries }), keep);
    },
  },
});
