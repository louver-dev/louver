import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

import { ConfigEdit } from "../../src/flag-config/config-edit.ts";
import { changesIn, isOutdated } from "../../src/flag-config/draft.ts";
import type { Draft } from "../../src/flag-config/draft.ts";
import { Outcome, emptyEntry } from "../../src/flags/drafts/draft-entry.ts";
import type { DraftEntry } from "../../src/flags/drafts/draft-entry.ts";
import {
  DraftStep,
  SaveAnswer,
  answerSave,
  startSave,
  stepEntry,
} from "../../src/flags/drafts/draft-step.ts";
import { editedFlag } from "./flag-config.ts";

type Version = typeof CurrentConfigSchema.Type;

type Part = "rules" | "switch";

interface Request {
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

const hasRuleOn = ({ rules }: FlagConfig) => Equal.equals(rules, [rule(true)]);

const flip = {
  rules: (config: FlagConfig) => ({
    ...config,
    rules: [rule(!hasRuleOn(config))],
  }),
  switch: (config: FlagConfig) => ({ ...config, on: !config.on }),
};

const editTo = (config: FlagConfig) => ({
  rules: ConfigEdit.PickedVariant({
    place: Option.some("r1"),
    variant: hasRuleOn(config) ? "off" : "on",
  }),
  switch: ConfigEdit.Switched({ isOn: !config.on }),
});

interface World {
  readonly answer: Option.Option<typeof SaveAnswer.Type>;
  readonly entry: DraftEntry;
  readonly loaded: Version;
  readonly loading: Option.Option<Version>;
  readonly request: Option.Option<Request>;
  readonly saved: Version;
  readonly strays: readonly Request[];
}

const begin: World = {
  answer: Option.none(),
  entry: emptyEntry,
  loaded: start,
  loading: Option.none(),
  request: Option.none(),
  saved: start,
  strays: [],
};

const partsOf = (config: FlagConfig) => [
  ["rules", hasRuleOn(config)],
  ["switch", config.on],
];

const versionOf = ({ config, revision }: Version) => ({
  config: partsOf(config),
  revision,
});

const draftOf = (draft: Draft) => ({
  base: versionOf(draft.base),
  config: partsOf(changesIn(draft).finished),
});

const requestOf = ({ config, revision }: Version) => ({
  config: partsOf(config),
  expected: revision - 1,
});

const observe = ({ entry, loaded, loading, saved }: World) => {
  const { draft, outcome, running, unanswered } = entry;

  return {
    loading: loading.pipe(Option.map(versionOf), Option.getOrNull),
    page: {
      discarded: outcome.pipe(
        Option.filter(Outcome.guards.Discarded),
        Option.map((discarded) => draftOf(discarded.draft)),
        Option.getOrNull
      ),
      draft: draft.pipe(Option.map(draftOf), Option.getOrNull),
      failed: Option.exists(outcome, Outcome.guards.Refused),
      known: draft.pipe(
        Option.map(({ base }) => base.revision),
        Option.getOrElse(() => loaded.revision)
      ),
      loaded: versionOf(loaded),
      lost: false,
      running: running.pipe(
        Option.map(({ result }) => requestOf(result)),
        Option.getOrNull
      ),
      unanswered: Arr.dedupe(
        Arr.map(unanswered, ({ result }) => requestOf(result))
      ),
    },
    saved: versionOf(saved),
  };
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

const configShown = ({ entry, loaded }: World) =>
  Option.match(entry.draft, {
    onNone: () => loaded.config,
    onSome: (draft) => changesIn(draft).finished,
  });

const edit = (part: Part) => (world: World) =>
  Option.some(
    stepped(
      world,
      DraftStep.Edited({
        edit: editTo(configShown(world))[part],
        flag: editedFlag,
      })
    )
  );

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
  world.entry.draft.pipe(
    Option.filter(canUndo(part)),
    Option.map(() => stepped(world, DraftStep.Undone()))
  );

const canWrite = (world: World, { expectedRevision }: Request) =>
  expectedRevision === world.saved.revision && expectedRevision < lastRevision;

const written = ({ config, expectedRevision }: Request) => ({
  config,
  revision: expectedRevision + 1,
});

const othersSave = (part: Part) => (world: World) =>
  world.saved.revision < lastRevision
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
    withEntry(world, answerSave(world.entry, result.revision - 1, answer))
  );

const whenDraft =
  (step: typeof DraftStep.Type, isPossible: (draft: Draft) => boolean) =>
  (world: World) =>
    world.entry.draft.pipe(
      Option.filter(
        (draft) => Option.isNone(world.entry.running) && isPossible(draft)
      ),
      Option.map(() => stepped(world, step))
    );

const actions = {
  bringBack: (world) =>
    world.entry.outcome.pipe(
      Option.filter(Outcome.guards.Discarded),
      Option.map(() => stepped(world, DraftStep.BroughtBack()))
    ),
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
  loseLoad: (world) =>
    Option.map(world.loading, () => ({ ...world, loading: Option.none() })),
  othersSaveRules: othersSave("rules"),
  othersSaveSwitch: othersSave("switch"),
  receive: (world) =>
    Option.flatMap(world.answer, (answer) => answered(world, answer)),
  save: (world) =>
    Option.map(startSave(world.entry), ({ entry, request }) => ({
      ...world,
      entry,
      request: Option.some(request),
    })),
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
              answer: Option.some(SaveAnswer.Refused({ refusal: "conflict" })),
            };
      })
    ),
  serveUnanswered: (world) =>
    Option.map(
      Arr.findFirst(world.strays, (request) => canWrite(world, request)),
      (request) => ({ ...world, saved: written(request) })
    ),
  startLoad: (world) =>
    Option.isNone(world.loading)
      ? Option.some({ ...world, loading: Option.some(world.saved) })
      : Option.none(),
  takeOver: (world) =>
    whenDraft(DraftStep.TookOver(), (draft) => isOutdated(draft, world.loaded))(
      world
    ),
  undoRules: undo("rules"),
  undoSwitch: undo("switch"),
} satisfies Record<string, (world: World) => Option.Option<World>>;

const names = Record.keys(actions);

const nameParts = /^(?<action>.+?)(?:_(?<part>rules|switch))?$/u;

/** The name of a step in a trace. */
export type Step = keyof typeof actions;

const record = <A>(
  steps: readonly A[],
  pick: (step: A, possible: readonly Step[]) => Option.Option<Step>
) => {
  const trace = createTrace(observe(begin));

  Arr.reduce(steps, begin, (world, step) => {
    const possible = Arr.filter(names, (name) =>
      Option.isSome(actions[name](world))
    );

    const name = Option.getOrThrow(pick(step, possible));
    const next = Option.getOrThrow(actions[name](world));

    const { action = "", part } =
      nameParts.exec(Str.camelToSnake(name))?.groups ?? {};

    trace.step(action, Arr.fromNullishOr(part), observe(next));

    return next;
  });

  return trace;
};

/** Runs these steps in this order. */
export const recordByName = (...steps: readonly Step[]) =>
  record(steps, (name) => Option.some(name));

/** Runs as many steps as there are `picks`. Each one picks from the steps that are possible then. */
export const recordAnything = (picks: readonly number[]) =>
  record(picks, (pick, possible) => Arr.get(possible, pick % possible.length));

/** How a trace has to follow the model. */
export const likeTheModel = {
  maxStutters: 0,
  model: "drafts",
  requireFields: Record.keys(observe(begin)),
};
