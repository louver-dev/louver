import { Forbidden } from "@louver/contracts/project/access";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Story from "effect/ui/testing/Story";

import { ConfigEdit } from "../../src/flag-config/config-edit.ts";
import { changesIn } from "../../src/flag-config/draft.ts";
import {
  DraftStep,
  SaveAnswer,
} from "../../src/flag-config/drafts/draft-step.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
  hasDraft,
  hasDrafts,
  hasLostDraft,
} from "../../src/flag-config/drafts/drafts.ts";
import { RunSaveConfig } from "../../src/flag-config/drafts/run-save-config.ts";
import { kiosk, production } from "./kiosk.ts";
import { untouched } from "./louver/flag-configs.ts";
import { beta } from "./louver/segments.ts";
import { flagOf } from "./overview.ts";

const flag = flagOf(1);

/** What the person saw when they started. */
export const current = { config: untouched, revision: 1 };
const newer = { config: { ...untouched, offVariant: "on" }, revision: 2 };

export const place = {
  environmentId: production.id,
  flagId: flag.id,
  projectId: kiosk.id,
};

const step = (next: typeof DraftStep.Type, on = current) =>
  DraftsMessage.SteppedDraft({
    place,
    current: on,
    flagKey: flag.key,
    step: next,
  });

type AllDrafts = Parameters<typeof entryAt>[0];

const isSavedAs = (drafts: AllDrafts, config: FlagConfig) =>
  Option.exists(entryAt(drafts, place).draft, (draft) =>
    Equal.equals(changesIn(draft).finished, config)
  );

const canEndDraft = (drafts: AllDrafts) =>
  DraftsMessage.matchOrElse(
    {
      CompletedSaveDraft: ({ answer }) =>
        SaveAnswer.guards.Saved(answer) &&
        isSavedAs(drafts, answer.result.config),
      SteppedDraft: (message) =>
        DraftStep.guards.Discarded(message.step) ||
        isSavedAs(drafts, message.current.config),
    },
    () => false
  );

const keepsDraft = ({
  after,
  before,
  message,
}: Story.Transition<AllDrafts, typeof DraftsMessage.Type>) =>
  !hasDraft(before, place) ||
  hasDraft(after, place) ||
  canEndDraft(before)(message);

const isSaveOn = (expectedRevision: number) =>
  Schema.is(
    Schema.Struct({ expectedRevision: Schema.Literal(expectedRevision) })
  );

const save = DraftsMessage.PressedSave({ place });

const switchOn = step(
  DraftStep.Edited({ flag, edit: ConfigEdit.Switched({ isOn: true }) })
);

const pickOffVariant = step(
  DraftStep.Edited({
    flag,
    edit: ConfigEdit.PickedOffVariant({ variant: "on" }),
  })
);

/**
 * Sends edits, saves and the revision of somebody else in every order, with every answer of the
 * server. It throws when a change of the person gets lost, or when a second save starts too early.
 */
export const exploreDrafts = () =>
  Story.explore(
    Drafts,
    {},
    {
      commands: [
        [
          RunSaveConfig,
          {
            error: [new Forbidden({ needs: "admin" })],
            success: ({ config, expectedRevision }) => [
              { config, revision: expectedRevision + 1 },
            ],
          },
        ],
      ],
      depth: 5,
      invariant: ({ model, pending }) =>
        Option.match(entryAt(model, place).running, {
          onNone: () => true,
          onSome: ({ result }) =>
            Arr.filter(pending, ({ command }) =>
              isSaveOn(result.revision - 1)(command.args)
            ).length === 1,
        }),
      messages: [
        switchOn,
        pickOffVariant,
        save,
        step(DraftStep.Looked(), newer),
        step(DraftStep.Discarded()),
      ],
      transition: keepsDraft,
    }
  );

/** What the page asks the server when the person turns the flag on and saves. */
export const saveSwitchedOn = () => {
  const { current: story } = Story.start(Drafts, {}).send(switchOn).send(save);

  return Arr.map(story.pending, ({ command }) => command.args);
};

const whatIsLeft = (
  drafts: AllDrafts,
  shelf: "flags" | "segments" = "flags"
) => ({
  isKept: hasDrafts(drafts),
  isLost: hasLostDraft(drafts, {
    flagKey: flag.key,
    projectId: kiosk.id,
    shelf,
  }),
});

/** What is left of the draft of a person who turns the flag on, and after that loads each of these `lists`. Without `environmentIds`, the environment of the draft is there. */
export const draftsAfter = (
  lists: readonly {
    readonly environmentIds?: readonly (typeof production.id)[];
    readonly flagIds: readonly (typeof flag.id)[];
  }[]
) => {
  const { model } = Arr.reduce(
    lists,
    Story.start(Drafts, {}).send(switchOn),
    (story, { environmentIds = [production.id], flagIds }) =>
      story.send(
        DraftsMessage.ArrivedList({
          environmentIds,
          ids: flagIds,
          projectId: kiosk.id,
          shelf: "flags",
        })
      )
  ).current;

  return whatIsLeft(model);
};

/** What is left of that draft after the person deleted the flag or the project with this `id`. */
export const draftsAfterDelete = (id: (typeof place)["flagId" | "projectId"]) =>
  whatIsLeft(
    Story.start(Drafts, {})
      .send(switchOn)
      .send(DraftsMessage.LostSubject({ id })).current.model
  );

/** Where the draft of `segmentDraftAfter` belongs. */
export const segmentPlace = {
  environmentId: production.id,
  projectId: kiosk.id,
  segmentId: beta.id,
};

/** What is left of the draft of a person who changes a segment, after a page sends the message that `make` chooses. */
export const segmentDraftAfter = (
  make: (messages: typeof DraftsMessage) => typeof DraftsMessage.Type
) =>
  whatIsLeft(
    Story.start(Drafts, {})
      .send({ ...switchOn, place: segmentPlace })
      .send(make(DraftsMessage)).current.model,
    "segments"
  );
