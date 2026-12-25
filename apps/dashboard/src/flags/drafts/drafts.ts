import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { DraftStep, changesIn } from "../../flag-config/draft.ts";
import { GetConfig } from "../queries/get-config.ts";
import { AllDraftsSchema } from "./all-drafts.ts";
import type { DraftPlace } from "./all-drafts.ts";
import {
  Outcome,
  RefusalSchema,
  emptyEntry,
  stepEntry,
} from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";
import { RunSaveConfig } from "./run-save-config.ts";
import { warnBeforeLeaving } from "./warn-before-leaving.ts";

/**
 * What a page can ask for. `place` is an environment of a flag.
 *
 * - `Closed`: the person does not need to see the outcome any more.
 * - `Forgot`: throws all drafts away.
 * - `LostFlag`: throws the drafts of a flag away that does not exist any more.
 * - `PressedSave`: saves the draft. A page can close meanwhile.
 * - `Stepped`: changes the draft.
 */
export const DraftsMessage = UiSchema.TaggedEnum({
  Closed: { place: FlagConfigRefSchema },
  Forgot: {},
  LostFlag: { flagId: FlagConfigRefSchema.fields.flagId },
  PressedSave: { place: FlagConfigRefSchema },
  Refused: { place: FlagConfigRefSchema, refusal: RefusalSchema },
  Saved: {
    before: FlagConfigSchema,
    place: FlagConfigRefSchema,
    result: CurrentConfigSchema,
  },
  Stepped: { place: FlagConfigRefSchema, step: DraftStep },
});

const keyOf = ({ environmentId, flagId }: DraftPlace) =>
  `${flagId}/${environmentId}`;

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

const isUnsaved = ({ draft }: DraftEntry) =>
  Option.exists(draft, (known) => changesIn(known).isChanged);

/** Whether the person changed something in this place and did not save it. */
export const hasDraft = (
  drafts: typeof AllDraftsSchema.Type,
  place: DraftPlace
) => isUnsaved(entryAt(drafts, place));

/** Whether there is a draft anywhere. */
export const hasDrafts = (drafts: typeof AllDraftsSchema.Type) =>
  Rec.some(drafts, isUnsaved);

const LoadConfig = Command.make("LoadConfig", {}, () =>
  Query.invalidate(GetConfig).pipe(Effect.as(Component.noop))
);

/**
 * Keeps the drafts of all flags while the dashboard is open, and saves them. So a draft survives a
 * change of the page and a lost connection. The browser asks before the tab closes with a draft.
 */
export const Drafts = Component.define({
  message: DraftsMessage,
  model: AllDraftsSchema,
  name: "Drafts",
  restore: false,
  shares: {
    receives: ["Closed", "Forgot", "LostFlag", "PressedSave", "Stepped"],
    value: ({ model }) => model,
  },
}).make({
  init: () => Rec.empty(),
  subscriptions: ({ model }) => [hasDrafts(model) && warnBeforeLeaving],
  update: {
    Closed: (state, { place }) =>
      changeAt(state.model, place, (entry) => ({
        ...entry,
        outcome: Option.none(),
      })),

    Forgot: () => Rec.empty(),

    LostFlag: (state, { flagId }) =>
      Rec.filter(
        state.model,
        (_entry, key) => !Str.startsWith(`${flagId}/`)(key)
      ),

    PressedSave: (state, { place }) => {
      const { draft, isSaving } = entryAt(state.model, place);

      if (isSaving || Option.isNone(draft)) {
        return state.model;
      }

      const { base } = draft.value;
      const { finished, isChanged, unfinished } = changesIn(draft.value);

      if (!isChanged || unfinished.length > 0) {
        return state.model;
      }

      return state
        .set(
          changeAt(state.model, place, (entry) => ({
            ...entry,
            isSaving: true,
            outcome: Option.none(),
          }))
        )
        .run(
          RunSaveConfig.make({
            ...place,
            config: finished,
            expectedRevision: base.revision,
          }).pipe(
            Command.match({
              onFailure: (error) =>
                DraftsMessage.Refused({
                  place,
                  refusal: Match.value(error).pipe(
                    Match.tag("RevisionConflict", () => "conflict" as const),
                    Match.tag("Forbidden", () => "forbidden" as const),
                    Match.tag("InvalidConfig", () => "invalid" as const),
                    Match.tag(
                      "EnvironmentNotFound",
                      "FlagNotFound",
                      "ProjectNotFound",
                      () => "missing" as const
                    ),
                    Match.orElse(() => "unavailable" as const)
                  ),
                }),
              onSuccess: (result) =>
                DraftsMessage.Saved({ before: base.config, place, result }),
            })
          )
        );
    },

    Refused: (state, { place, refusal }) => {
      const next = state.set(
        changeAt(state.model, place, (entry) => ({
          ...entry,
          isSaving: false,
          outcome: Option.some(Outcome.Refused({ refusal })),
        }))
      );

      return refusal === "conflict" ? next.run(LoadConfig.make()) : next;
    },

    Saved: (state, { before, place, result }) =>
      changeAt(state.model, place, (entry) => ({
        draft: stepEntry(entry, DraftStep.Saved({ result })).draft,
        isSaving: false,
        outcome: Option.some(
          Outcome.Saved({ before, revision: result.revision })
        ),
      })),

    Stepped: (state, { place, step }) =>
      changeAt(state.model, place, (entry) => stepEntry(entry, step)),
  },
});
