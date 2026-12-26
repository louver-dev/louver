import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { SegmentConfigRefSchema } from "@louver/contracts/segment/config";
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

import { GetSegmentConfig } from "../../projects/queries/get-segment-config.ts";
import { TabEvent, hearTab } from "../../session/tab-events.ts";
import { AllDraftsSchema, DraftPlaceSchema } from "./all-drafts.ts";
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
import { GetConfig } from "./get-config.ts";
import { RunSaveConfig } from "./run-save-config.ts";
import { RunSaveSegment } from "./run-save-segment.ts";
import { segmentOfConfig } from "./segment-config.ts";
import { warnBeforeLeaving } from "./warn-before-leaving.ts";

/**
 * What a page can ask for. `place` is an environment of a flag or of a segment, `flagKey` is the key
 * of either, and `current` is the newest revision that the page has loaded.
 *
 * - `Answered`: the server has answered to a save.
 * - `ArrivedEnvironments`: the page has loaded all environments of a project. The drafts in all others are out of sight.
 * - `ArrivedFlags`: the page has loaded all flags and environments of a project. The drafts of all others are out of sight until their flag and their environment are on a list again.
 * - `ArrivedSegments`: the same for the segments of a project.
 * - `Forgot`: throws all drafts away.
 * - `Lost`: throws the drafts of a flag, a segment, an environment or a project away, because the person deleted it.
 * - `PressedSave`: saves the draft. A page can close meanwhile.
 * - `Stepped`: changes the draft.
 */
export const DraftsMessage = UiSchema.TaggedEnum({
  Answered: {
    answer: SaveAnswer,
    expectedRevision: Schema.Natural,
    place: DraftPlaceSchema,
  },
  ArrivedEnvironments: {
    environmentIds: Schema.Array(FlagConfigRefSchema.fields.environmentId),
    projectId: FlagConfigRefSchema.fields.projectId,
  },
  ArrivedFlags: {
    environmentIds: Schema.Array(FlagConfigRefSchema.fields.environmentId),
    flagIds: Schema.Array(FlagConfigRefSchema.fields.flagId),
    projectId: FlagConfigRefSchema.fields.projectId,
  },
  ArrivedSegments: {
    environmentIds: Schema.Array(SegmentConfigRefSchema.fields.environmentId),
    projectId: SegmentConfigRefSchema.fields.projectId,
    segmentIds: Schema.Array(SegmentConfigRefSchema.fields.segmentId),
  },
  Forgot: {},
  Lost: {
    id: Schema.Union([
      FlagConfigRefSchema.fields.environmentId,
      FlagConfigRefSchema.fields.flagId,
      FlagConfigRefSchema.fields.projectId,
      SegmentConfigRefSchema.fields.segmentId,
    ]),
  },
  PressedSave: { place: DraftPlaceSchema },
  Stepped: {
    current: CurrentConfigSchema,
    flagKey: Schema.String,
    place: DraftPlaceSchema,
    step: DraftStep,
  },
});

const shelfOf = (projectId: string, shelf: "flags" | "segments") =>
  `${projectId}/${shelf}/`;

const keyOf = (place: DraftPlace) =>
  "flagId" in place
    ? `${shelfOf(place.projectId, "flags")}${place.flagId}/${place.environmentId}`
    : `${shelfOf(place.projectId, "segments")}${place.segmentId}/${place.environmentId}`;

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

/** Whether there is a draft of any flag or segment that still exists. */
export const hasDrafts = (drafts: typeof AllDraftsSchema.Type) =>
  Rec.some(drafts, (entry) => !entry.isMissing && isUnsaved(entry));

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
    drafts,
    (entry, place) =>
      entry.isMissing &&
      isUnsaved(entry) &&
      entry.flagKey === flagKey &&
      Str.startsWith(shelfOf(projectId, shelf))(place)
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
          "ProjectNotFound",
          "SegmentNotFound"
        ),
      },
      () => "missing" as const
    ),
    Match.when({ _tag: "Unauthorized" }, () => "signedOut" as const),
    Match.orElse(() => "unavailable" as const)
  );

const hearDeleted = hearTab(TabEvent.guards.Deleted, ({ id }) =>
  DraftsMessage.Lost({ id })
);

const LoadConfig = Command.make("LoadConfig", {}, () =>
  Query.invalidate(GetConfig).pipe(Effect.as(Component.noop))
);

const LoadSegment = Command.make("LoadSegment", {}, () =>
  Query.invalidate(GetSegmentConfig).pipe(Effect.as(Component.noop))
);

const markMissing = (
  drafts: typeof AllDraftsSchema.Type,
  shelf: string,
  {
    environmentIds,
    ids,
  }: {
    readonly environmentIds: readonly string[];
    readonly ids: readonly string[];
  }
) => {
  const known = HashSet.fromIterable(
    Arr.cartesianWith(
      ids,
      environmentIds,
      (id, environmentId) => `${shelf}${id}/${environmentId}`
    )
  );

  return Rec.map(drafts, (entry, place) =>
    Str.startsWith(shelf)(place)
      ? { ...entry, isMissing: !HashSet.has(known, place) }
      : entry
  );
};

/**
 * Keeps the drafts of all flags and segments while the dashboard is open, and saves them. So a draft survives a
 * change of the page, a lost connection and the end of the session. The browser asks before the tab closes with a draft.
 */
export const Drafts = Component.define({
  message: DraftsMessage,
  model: AllDraftsSchema,
  name: "Drafts",
  restore: false,
  shares: {
    receives: [
      "ArrivedEnvironments",
      "ArrivedFlags",
      "ArrivedSegments",
      "Forgot",
      "Lost",
      "PressedSave",
      "Stepped",
    ],
    value: ({ model }) => model,
  },
}).make({
  init: () => Rec.empty(),
  subscriptions: ({ model }) => [
    hearDeleted,
    hasDrafts(model) && warnBeforeLeaving,
  ],
  update: {
    Answered: (state, { answer, expectedRevision, place }) => {
      const next = state.set(
        changeAt(state.model, place, (entry) =>
          answerSave(entry, expectedRevision, answer)
        )
      );

      const hasConflict =
        SaveAnswer.guards.Refused(answer) && answer.refusal === "conflict";

      if (!hasConflict) {
        return next;
      }

      return "segmentId" in place
        ? next.run(LoadSegment.make())
        : next.run(LoadConfig.make());
    },

    ArrivedEnvironments: (state, { environmentIds, projectId }) =>
      Rec.map(state.model, (entry, place) =>
        isAbout(place, projectId) &&
        !Arr.some(environmentIds, (id) => isAbout(place, id))
          ? { ...entry, isMissing: true }
          : entry
      ),

    ArrivedFlags: (state, { environmentIds, flagIds, projectId }) =>
      markMissing(state.model, shelfOf(projectId, "flags"), {
        environmentIds,
        ids: flagIds,
      }),

    ArrivedSegments: (state, { environmentIds, projectId, segmentIds }) =>
      markMissing(state.model, shelfOf(projectId, "segments"), {
        environmentIds,
        ids: segmentIds,
      }),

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

          const next = state.set(changeAt(state.model, place, () => entry));

          const onFailure = (error: { readonly _tag: string }) =>
            answered(SaveAnswer.Refused({ refusal: refusalOf(error) }));

          return "flagId" in place
            ? next.run(
                RunSaveConfig.make({ ...place, ...request }).pipe(
                  Command.match({
                    onFailure,
                    onSuccess: (result) =>
                      answered(SaveAnswer.Saved({ result })),
                  })
                )
              )
            : next.run(
                RunSaveSegment.make({
                  ...place,
                  config: segmentOfConfig(request.config),
                  expectedRevision: request.expectedRevision,
                }).pipe(
                  Command.match({
                    onFailure,
                    onSuccess: ({ revision }) =>
                      answered(
                        SaveAnswer.Saved({
                          result: { config: request.config, revision },
                        })
                      ),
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
