import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn, isOutdated } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import {
  Outcome,
  emptyEntry,
} from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import {
  hearStored,
  unwritten,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { editedFlag } from "#test/setup/flag-config.ts";

export type Version = typeof CurrentConfigSchema.Type;

type Part = "rules" | "switch";

export interface Request {
  readonly config: FlagConfig;
  readonly expectedRevision: number;
}

const lastRevision = 3;

const rule = (isOn: boolean) => ({
  conditions: [],
  id: "r1",
  serve: { type: "variant" as const, variant: isOn ? "on" : "off" },
});

const start: Version = {
  config: {
    fallthrough: { type: "variant", variant: "off" },
    offVariant: "off",
    on: false,
    rules: [rule(false)],
    targets: [],
  },
  revision: 0,
};

export const hasRuleOn = ({ rules }: FlagConfig) =>
  Equal.equals(rules, [rule(true)]);

const flip = {
  rules: (config: FlagConfig) => ({
    ...config,
    rules: [rule(!hasRuleOn(config))],
  }),
  switch: (config: FlagConfig) => ({ ...config, on: !config.on }),
};

export const editTo = (config: FlagConfig) => ({
  rules: ConfigEdit.PickedVariant({
    place: Option.some("r1"),
    variant: hasRuleOn(config) ? "off" : "on",
  }),
  switch: ConfigEdit.Switched({ isOn: !config.on }),
});

/** A person with a draft, the server, and what is on its way between them. */
export interface World {
  readonly answer: Option.Option<typeof SaveAnswer.Type>;
  readonly entry: DraftEntry;
  readonly isAway: boolean;
  readonly isDeleted: boolean;
  readonly loaded: Version;
  readonly loading: Option.Option<Version>;
  readonly request: Option.Option<Request>;
  readonly saved: Version;
  readonly strays: readonly Request[];
}

export const begin: World = {
  answer: Option.none(),
  entry: emptyEntry,
  isAway: false,
  isDeleted: false,
  loaded: start,
  loading: Option.none(),
  request: Option.none(),
  saved: start,
  strays: [],
};

const withEntry = (world: World, entry: DraftEntry) =>
  Option.isSome(entry.running)
    ? ({ ...world, entry } satisfies World)
    : ({
        ...world,
        entry,
        answer: Option.none(),
        request: Option.none(),
        strays: [...world.strays, ...Option.toArray(world.request)],
      } satisfies World);

const stepped = (world: World, step: typeof DraftStep.Type) =>
  withEntry(world, stepEntry(world.entry, step, world.loaded));

const showsFlag = ({ entry, isAway }: World) => !entry.isMissing && !isAway;

const canLoad = (world: World) => !world.isDeleted && showsFlag(world);

const whenShown = <A>(world: World, value: Option.Option<A>) =>
  Option.filter(value, () => showsFlag(world));

const shownDraft = (world: World) => whenShown(world, world.entry.draft);

/** The configuration that a page shows, with the draft. */
export const configShown = ({
  entry,
  loaded,
}: Pick<World, "entry" | "loaded">) =>
  Option.match(entry.draft, {
    onNone: () => loaded.config,
    onSome: (draft) => changesIn(draft).finished,
  });

const edit = (part: Part) => (world: World) =>
  showsFlag(world)
    ? Option.some(
        stepped(
          world,
          DraftStep.Edited({
            edit: editTo(configShown(world))[part],
            flag: editedFlag,
          })
        )
      )
    : Option.none();

const canUndo = (part: Part) => (draft: Draft) =>
  Option.exists(
    Arr.last(draft.past),
    (config) =>
      hasPart[part](changesIn({ ...draft, config }).finished) !==
      hasPart[part](changesIn(draft).finished)
  );

const hasPart = {
  rules: hasRuleOn,
  switch: (config: FlagConfig) => config.on,
};

const undo = (part: Part) => (world: World) =>
  shownDraft(world).pipe(
    Option.filter(canUndo(part)),
    Option.map(() => stepped(world, DraftStep.Undone()))
  );

const canWrite = (world: World, { expectedRevision }: Request) =>
  !world.isDeleted &&
  expectedRevision === world.saved.revision &&
  expectedRevision < lastRevision;

const written = ({ config, expectedRevision }: Request) => ({
  config,
  revision: expectedRevision + 1,
});

const othersSave = (part: Part) => (world: World) =>
  !world.isDeleted && world.saved.revision < lastRevision
    ? Option.some({
        ...world,
        saved: {
          config: flip[part](world.saved.config),
          revision: world.saved.revision + 1,
        },
      })
    : Option.none();

const answered = (world: World, answer: typeof SaveAnswer.Type) =>
  Option.map(world.entry.running, ({ result }) =>
    withEntry(
      world,
      answerSave(
        world.entry,
        { config: result.config, expectedRevision: result.revision - 1 },
        answer
      )
    )
  );

const whenDraft =
  (step: typeof DraftStep.Type, isPossible: (draft: Draft) => boolean) =>
  (world: World) =>
    shownDraft(world).pipe(
      Option.filter(
        (draft) => Option.isNone(world.entry.running) && isPossible(draft)
      ),
      Option.map(() => stepped(world, step))
    );

const none = { entries: {}, stored: {} };

const here = "project/flags/flag/environment";

const openAgain = (world: World) => {
  const entries = hearStored(
    { ...none, isRestored: false, lists: {}, userId: Option.none() },
    Rec.getSomes(unwritten({ ...none, entries: { [here]: world.entry } }))
  );

  const entry = Rec.get(entries, here).pipe(Option.getOrElse(() => emptyEntry));

  return {
    ...world,
    entry: { ...entry, isMissing: false },
    loaded: world.saved,
    loading: Option.none(),
  } satisfies World;
};

/** What can happen next. Each one is nothing when it cannot happen now. */
export const actions = {
  bringBack: (world) =>
    whenShown(world, world.entry.outcome).pipe(
      Option.filter(Outcome.guards.Discarded),
      Option.map(() => stepped(world, DraftStep.BroughtBack()))
    ),
  comeBack: (world) =>
    world.isAway ? Option.some({ ...world, isAway: false }) : Option.none(),
  discard: whenDraft(
    DraftStep.Discarded(),
    (draft) => changesIn(draft).isChanged
  ),
  editRules: edit("rules"),
  editSwitch: edit("switch"),
  finishLoad: (world) =>
    Option.map(world.loading, (loaded) =>
      stepped({ ...world, loaded, loading: Option.none() }, DraftStep.Looked())
    ),
  giveUp: (world) =>
    answered(world, SaveAnswer.Refused({ refusal: "unavailable" })),
  findFlag: (world) =>
    !world.isAway && world.entry.isMissing && !world.isDeleted
      ? Option.some(withEntry(world, { ...world.entry, isMissing: false }))
      : Option.none(),
  leave: (world) =>
    world.isAway
      ? Option.none()
      : Option.some({ ...world, isAway: true, loading: Option.none() }),
  loseLoad: (world) =>
    Option.map(world.loading, () => ({ ...world, loading: Option.none() })),
  missFlag: (world) =>
    showsFlag(world)
      ? Option.some(
          withEntry(
            { ...world, loading: Option.none() },
            { ...world.entry, isMissing: true }
          )
        )
      : Option.none(),
  othersDelete: (world) =>
    world.isDeleted
      ? Option.none()
      : Option.some({ ...world, isDeleted: true }),
  othersSaveRules: othersSave("rules"),
  othersSaveSwitch: othersSave("switch"),
  receive: (world) =>
    Option.flatMap(world.answer, (answer) => answered(world, answer)),
  reload: (world) =>
    !world.isDeleted && !world.isAway && Option.isNone(world.entry.running)
      ? Option.some(stepped(openAgain(world), DraftStep.Looked()))
      : Option.none(),
  save: (world) =>
    Option.map(
      whenShown(world, startSave(world.entry)),
      ({ entry, request }) => ({
        ...world,
        entry,
        request: Option.some(request),
      })
    ),
  serve: (world) =>
    world.request.pipe(
      Option.filter((request) => request.expectedRevision < lastRevision),
      Option.map((request) => {
        const next = { ...world, request: Option.none() };

        return canWrite(world, request)
          ? {
              ...next,
              answer: Option.some(
                SaveAnswer.Saved({ result: written(request) })
              ),
              saved: written(request),
            }
          : {
              ...next,
              answer: Option.some(
                SaveAnswer.Refused({
                  refusal: world.isDeleted ? "missing" : "conflict",
                })
              ),
            };
      })
    ),
  serveUnanswered: (world) =>
    Option.map(
      Arr.findFirst(world.strays, (request) => canWrite(world, request)),
      (request) => ({ ...world, saved: written(request) })
    ),
  startLoad: (world) =>
    canLoad(world) && Option.isNone(world.loading)
      ? Option.some({ ...world, loading: Option.some(world.saved) })
      : Option.none(),
  takeOver: (world) =>
    whenDraft(DraftStep.TookOver(), (draft) => isOutdated(draft, world.loaded))(
      world
    ),
  turnAway: (world) =>
    Option.map(world.request, () => ({
      ...world,
      answer: Option.some(SaveAnswer.Refused({ refusal: "signedOut" })),
      request: Option.none(),
    })),
  undoRules: undo("rules"),
  undoSwitch: undo("switch"),
} satisfies Record<string, (world: World) => Option.Option<World>>;
