import { Forbidden } from "@louver/contracts/project/access";
import { flagOf } from "@louver/contracts/test-overview";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Story from "effect/ui/testing/Story";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn } from "#dashboard/flag-config/draft.ts";
import type { DraftPlace } from "#dashboard/flag-config/drafts/all-drafts.ts";
import {
  DraftStep,
  SaveAnswer,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { KeepDrafts } from "#dashboard/flag-config/drafts/draft-storage.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
  hasDraft,
  hasDrafts,
  hasLostDraft,
} from "#dashboard/flag-config/drafts/drafts.ts";
import { unwritten } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { RunSaveConfig } from "#dashboard/flag-config/drafts/run-save-config.ts";
import { arrivedList } from "#dashboard/pages/projects/arrived-list.ts";
import { untouched } from "#test/setup/louver/flag-configs.ts";
import { beta } from "#test/setup/louver/segments.ts";

import { kiosk, lena, production } from "./kiosk.ts";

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

export const segmentPlace = {
  environmentId: production.id,
  projectId: kiosk.id,
  segmentId: beta.id,
};

/** What a list has, and what the drafts are of. */
export type Shelf = "flags" | "segments";

const changes = {
  flags: switchOn,
  segments: { ...switchOn, place: segmentPlace },
};

/** A loaded list of flags or segments. It has everything that has a draft, except for what is `missing`. */
export const listOf = (shelf: Shelf, missing?: "environment" | "subject") =>
  DraftsMessage.ArrivedList({
    environmentIds: missing === "environment" ? [] : [production.id],
    ids: missing === "subject" ? [] : [flag.id, beta.id],
    projectId: kiosk.id,
    shelf,
  });

/** What the server found when it looked for some places, or else for the flag and the segment. */
export const found = (
  existing: readonly DraftPlace[],
  checked: typeof existing = [place, segmentPlace]
) => DraftsMessage.CheckedPlaces({ checked, existing });

/** What the drafts hear when the list of flags is empty, after it has arrived or while the tab connects again. */
export const emptyList = (when: "arrived" | "reconnecting") =>
  Option.toArray(
    arrivedList(
      { projectId: kiosk.id, shelf: "flags" },
      {
        environments: AsyncResult.success([production]),
        items: AsyncResult.success([], { waiting: when === "reconnecting" }),
      }
    )
  );

/** What is left of the draft of a person who changes a flag or a segment, after these `messages`. */
export const whatIsLeft = (
  shelf: Shelf,
  ...messages: readonly (typeof DraftsMessage.Type)[]
) => {
  const { model } = Arr.reduce(
    messages,
    Story.start(Drafts, {}).send(changes[shelf]),
    (story, message) => story.send(message)
  ).current;

  return {
    isKept: hasDrafts(model),
    isLost: hasLostDraft(model, {
      flagKey: flag.key,
      projectId: kiosk.id,
      shelf,
    }),
  };
};

/** Says that the person deleted the flag, the segment or the project with this `id`. */
export const { LostSubject } = DraftsMessage;

type DraftsStory = Story.Steps<typeof Drafts>;

const keepInBrowser = (story: DraftsStory) =>
  story.resolve(KeepDrafts, unwritten(story.model));

const signIn = (story: DraftsStory) =>
  story.send(DraftsMessage.SignedIn({ userId: lena.id }));

const restoreNothing = (story: DraftsStory) =>
  story.send(DraftsMessage.RestoredDrafts({ drafts: {} }));

const startDraft = (story: DraftsStory) =>
  story.pipe(signIn, restoreNothing).send(switchOn).pipe(keepInBrowser);

/** Every message that changes what the browser has to keep, after the messages that lead to it. */
export const changesToKeep = {
  ArrivedList: (story) => startDraft(story).send(listOf("flags", "subject")),
  CheckedPlaces: (story) => startDraft(story).send(found([])),
  CompletedSaveDraft: (story) =>
    startDraft(story)
      .send(save)
      .pipe(keepInBrowser)
      .resolve(RunSaveConfig, { revision: 2 }),
  LostSubject: (story) => startDraft(story).send(LostSubject({ id: flag.id })),
  PressedSave: (story) => startDraft(story).send(save),
  RestoredDrafts: (story) => signIn(story).send(switchOn).pipe(restoreNothing),
  SteppedDraft: (story) => startDraft(story).send(step(DraftStep.Discarded())),
} satisfies Record<string, (story: DraftsStory) => DraftsStory>;

/** What a tab writes to the browser after a `change`, and what the browser does not have yet. */
export const writtenAfter = (
  change: (typeof changesToKeep)[keyof typeof changesToKeep]
) => {
  const { model, pending } = change(Story.start(Drafts, {})).current;

  return {
    missing: unwritten(model),
    written: Arr.filterMap(pending, ({ command }) =>
      command.name === "KeepDrafts"
        ? Result.succeed(command.args)
        : Result.failVoid
    ),
  };
};
