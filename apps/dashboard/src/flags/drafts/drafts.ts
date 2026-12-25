import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as HashSet from "effect/HashSet";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { GetConfig } from "../queries/get-config.ts";
import { AllDraftsSchema } from "./all-drafts.ts";
import type { DraftPlace } from "./all-drafts.ts";
import { emptyEntry, isUnsaved } from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "./draft-step.ts";
import { RunSaveConfig } from "./run-save-config.ts";
import { warnBeforeLeaving } from "./warn-before-leaving.ts";

/**
 * What a page can ask for. `place` is an environment of a flag, and `current` is the newest revision
 * that the page has loaded.
 *
 * - `Answered`: the server has answered to a save.
 * - `ArrivedFlags`: the page has loaded all flags and environments of a project. The drafts of all others are out of sight until their flag and their environment are on a list again.
 * - `Forgot`: throws all drafts away.
 * - `Lost`: throws the drafts of a flag, an environment or a project away, because the person deleted it.
 * - `PressedSave`: saves the draft. A page can close meanwhile.
 * - `Stepped`: changes the draft.
 */
export const DraftsMessage = UiSchema.TaggedEnum({
  Answered: {
    answer: SaveAnswer,
    expectedRevision: Schema.Natural,
    place: FlagConfigRefSchema,
  },
  ArrivedFlags: {
    environmentIds: Schema.Array(FlagConfigRefSchema.fields.environmentId),
    flagIds: Schema.Array(FlagConfigRefSchema.fields.flagId),
    projectId: FlagConfigRefSchema.fields.projectId,
  },
  Forgot: {},
  Lost: {
    id: Schema.Union([
      FlagConfigRefSchema.fields.environmentId,
      FlagConfigRefSchema.fields.flagId,
      FlagConfigRefSchema.fields.projectId,
    ]),
  },
  PressedSave: { place: FlagConfigRefSchema },
  Stepped: {
    current: CurrentConfigSchema,
    flagKey: Schema.String,
    place: FlagConfigRefSchema,
    step: DraftStep,
  },
});

const keyOf = ({ environmentId, flagId, projectId }: DraftPlace) =>
  `${projectId}/${flagId}/${environmentId}`;

const isAbout = (place: string, id: string) =>
  Arr.contains(Str.split(place, "/"), id);

/** The draft of a place and what happened to the last one. */
export const entryAt = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) => Rec.get(drafts, keyOf(place)).pipe(Option.getOrElse(() => emptyEntry));

const changeAt = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace,
  change: (entry: DraftEntry) => DraftEntry
) => Rec.set(drafts, keyOf(place), change(entryAt(drafts, place)));

/** Whether the person changed something in this place and did not save it. */
export const hasDraft = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) => isUnsaved(entryAt(drafts, place));

/** Whether there is a draft of any flag that still exists. */
export const hasDrafts = (drafts: typeof AllDraftsSchema.Type) =>
  Rec.some(drafts, (entry) => !entry.isMissing && isUnsaved(entry));

/** Whether somebody deleted a flag for which the person had a draft. */
export const hasLostDraft = (
  drafts: typeof AllDraftsSchema.Type,
  flag: { readonly flagKey: string; readonly projectId: string }
) =>
  Rec.some(
    drafts,
    (entry, place) =>
      entry.isMissing &&
      isUnsaved(entry) &&
      entry.flagKey === flag.flagKey &&
      Str.startsWith(`${flag.projectId}/`)(place)
  );

const refusalOf = (error: { readonly _tag: string }) =>
  Match.value(error).pipe(
    Match.when({ _tag: "RevisionConflict" }, () => "conflict" as const),
    Match.when({ _tag: "Forbidden" }, () => "forbidden" as const),
    Match.when({ _tag: "InvalidConfig" }, () => "invalid" as const),
    Match.when(
      {
        _tag: Match.is(
          "EnvironmentNotFound",
          "FlagNotFound",
          "ProjectNotFound"
        ),
      },
      () => "missing" as const
    ),
    Match.when({ _tag: "Unauthorized" }, () => "signedOut" as const),
    Match.orElse(() => "unavailable" as const)
  );

const LoadConfig = Command.make("LoadConfig", {}, () =>
  Query.invalidate(GetConfig).pipe(Effect.as(Component.noop))
);

/**
 * Keeps the drafts of all flags while the dashboard is open, and saves them. So a draft survives a
 * change of the page, a lost connection and the end of the session. The browser asks before the tab closes with a draft.
 */
export const Drafts = Component.define({
  message: DraftsMessage,
  model: AllDraftsSchema,
  name: "Drafts",
  restore: false,
  shares: {
    receives: ["ArrivedFlags", "Forgot", "Lost", "PressedSave", "Stepped"],
    value: ({ model }) => model,
  },
}).make({
  init: () => Rec.empty(),
  subscriptions: ({ model }) => [hasDrafts(model) && warnBeforeLeaving],
  update: {
    Answered: (state, { answer, expectedRevision, place }) => {
      const next = state.set(
        changeAt(state.model, place, (entry) =>
          answerSave(entry, expectedRevision, answer)
        )
      );

      return SaveAnswer.guards.Refused(answer) && answer.refusal === "conflict"
        ? next.run(LoadConfig.make())
        : next;
    },

    ArrivedFlags: (state, { environmentIds, flagIds, projectId }) => {
      const known = HashSet.fromIterable(
        Arr.cartesianWith(flagIds, environmentIds, (flagId, environmentId) =>
          keyOf({ environmentId, flagId, projectId })
        )
      );

      return Rec.map(state.model, (entry, place) =>
        isAbout(place, projectId)
          ? { ...entry, isMissing: !HashSet.has(known, place) }
          : entry
      );
    },

    Forgot: () => Rec.empty(),

    Lost: (state, { id }) =>
      Rec.filter(state.model, (_entry, place) => !isAbout(place, id)),

    PressedSave: (state, { place }) =>
      Option.match(startSave(entryAt(state.model, place)), {
        onNone: () => state.model,
        onSome: ({ entry, request }) => {
          const answered = (answer: typeof SaveAnswer.Type) =>
            DraftsMessage.Answered({
              answer,
              place,
              expectedRevision: request.expectedRevision,
            });

          return state.set(changeAt(state.model, place, () => entry)).run(
            RunSaveConfig.make({ ...place, ...request }).pipe(
              Command.match({
                onFailure: (error) =>
                  answered(SaveAnswer.Refused({ refusal: refusalOf(error) })),
                onSuccess: (result) => answered(SaveAnswer.Saved({ result })),
              })
            )
          );
        },
      }),

    Stepped: (state, { current, flagKey, place, step }) =>
      changeAt(state.model, place, (entry) =>
        stepEntry({ ...entry, flagKey }, step, current)
      ),
  },
});
