import { describe, expect, it } from "@effect/vitest";
import type { CurrentConfigSchema } from "@louver/contracts/flag/config";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

import { ConfigEdit } from "../../src/flag-config/config-edit.ts";
import {
  DraftStep,
  changesIn,
  isOutdated,
  stepDraft,
} from "../../src/flag-config/draft.ts";
import type { Draft } from "../../src/flag-config/draft.ts";
import { editedFlag } from "../setup/flag-config.ts";

type Version = typeof CurrentConfigSchema.Type;

const lastRevision = 4;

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

interface Page {
  readonly answer: Option.Option<Option.Option<Version>>;
  readonly draft: Option.Option<Draft>;
  readonly loaded: Version;
  readonly loading: Option.Option<Version>;
  readonly request: Option.Option<{
    readonly config: FlagConfig;
    readonly expected: number;
  }>;
  readonly saved: Version;
  readonly waiting: boolean;
}

const begin: Page = {
  answer: Option.none(),
  draft: Option.none(),
  loaded: start,
  loading: Option.none(),
  request: Option.none(),
  saved: start,
  waiting: false,
};

const partsOf = (config: FlagConfig) => [
  ["rules", hasRuleOn(config)],
  ["switch", config.on],
];

const versionOf = ({ config, revision }: Version) => ({
  config: partsOf(config),
  revision,
});

const observe = ({ draft, loaded, loading, saved, waiting }: Page) => ({
  draft: draft.pipe(
    Option.map((known) => ({
      base: versionOf(known.base),
      config: partsOf(changesIn(known).finished),
    })),
    Option.getOrNull
  ),
  known: draft.pipe(
    Option.map(({ base }) => base.revision),
    Option.getOrElse(() => loaded.revision)
  ),
  loaded: versionOf(loaded),
  loading: loading.pipe(Option.map(versionOf), Option.getOrNull),
  saved: versionOf(saved),
  waiting,
});

const stepped = (page: Page, step: typeof DraftStep.Type) => ({
  ...page,
  draft: stepDraft(page.draft, step),
});

const configShown = ({ draft, loaded }: Page) =>
  Option.match(draft, {
    onNone: () => loaded.config,
    onSome: (known) => changesIn(known).finished,
  });

const edit = (part: "rules" | "switch") => (page: Page) =>
  Option.some(
    stepped(
      page,
      DraftStep.Edited({
        current: page.loaded,
        edit: editTo(configShown(page))[part],
        flag: editedFlag,
      })
    )
  );

const othersSave = (part: "rules" | "switch") => (page: Page) =>
  page.saved.revision < lastRevision
    ? Option.some({
        ...page,
        saved: {
          config: flip[part](page.saved.config),
          revision: page.saved.revision + 1,
        },
      })
    : Option.none();

const whileDrafting =
  (run: (page: Page, draft: Draft) => Page) => (page: Page) =>
    page.waiting
      ? Option.none()
      : Option.map(page.draft, (draft) => run(page, draft));

const actions = {
  discard: whileDrafting((page) =>
    stepped(page, DraftStep.Discarded({ current: page.loaded }))
  ),
  editRules: edit("rules"),
  editSwitch: edit("switch"),
  finishLoad: (page) =>
    Option.map(page.loading, (current) =>
      stepped(
        { ...page, loaded: current, loading: Option.none() },
        DraftStep.Arrived({ current })
      )
    ),
  giveUp: (page) =>
    page.waiting
      ? Option.some({ ...page, answer: Option.none(), waiting: false })
      : Option.none(),
  loseLoad: (page) =>
    Option.map(page.loading, () => ({ ...page, loading: Option.none() })),
  loseRequest: (page) =>
    Option.map(page.request, () => ({
      ...page,
      request: Option.none(),
      waiting: false,
    })),
  othersSaveRules: othersSave("rules"),
  othersSaveSwitch: othersSave("switch"),
  receive: (page) =>
    Option.map(page.answer, (answer) => {
      const next = { ...page, answer: Option.none(), waiting: false };

      return Option.match(answer, {
        onNone: () => next,
        onSome: (result) => stepped(next, DraftStep.Saved({ result })),
      });
    }),
  save: (page) =>
    page.draft.pipe(
      Option.filter(
        (draft) =>
          !page.waiting &&
          Option.isNone(page.request) &&
          changesIn(draft).isChanged &&
          !isOutdated(draft, page.loaded)
      ),
      Option.map((draft) => ({
        ...page,
        request: Option.some({
          config: changesIn(draft).finished,
          expected: draft.base.revision,
        }),
        waiting: true,
      }))
    ),
  serve: (page) =>
    page.request.pipe(
      Option.filter(({ expected }) => expected < lastRevision),
      Option.map(({ config, expected }) => {
        const isCurrent = expected === page.saved.revision;

        const saved = isCurrent
          ? { config, revision: expected + 1 }
          : page.saved;

        const answer = isCurrent ? Option.some(saved) : Option.none();

        return {
          ...page,
          answer: page.waiting ? Option.some(answer) : Option.none(),
          request: Option.none(),
          saved,
        };
      })
    ),
  startLoad: (page) =>
    Option.isNone(page.loading)
      ? Option.some({ ...page, loading: Option.some(page.saved) })
      : Option.none(),
  takeOver: (page) =>
    whileDrafting((_, draft) =>
      isOutdated(draft, page.loaded)
        ? stepped(page, DraftStep.TookOver({ current: page.loaded }))
        : page
    )(page).pipe(Option.filter((next) => next !== page)),
} satisfies Record<string, (page: Page) => Option.Option<Page>>;

const names = Record.keys(actions);

const nameParts = /^(?<action>.+?)(?:_(?<part>rules|switch))?$/u;

type Step = keyof typeof actions;

const record = <A>(
  steps: readonly A[],
  pick: (step: A, possible: readonly Step[]) => Option.Option<Step>
) => {
  const trace = createTrace(observe(begin));

  Arr.reduce(steps, begin, (page, step) => {
    const possible = Arr.filter(names, (name) =>
      Option.isSome(actions[name](page))
    );

    const name = Option.getOrThrow(pick(step, possible));
    const next = Option.getOrThrow(actions[name](page));

    const { action = "", part } =
      nameParts.exec(Str.camelToSnake(name))?.groups ?? {};

    trace.step(action, Arr.fromNullishOr(part), observe(next));

    return next;
  });

  return trace;
};

const recordByName = (...steps: readonly Step[]) =>
  record(steps, (name) => Option.some(name));

const likeTheModel = {
  maxStutters: 0,
  model: "drafts",
  requireFields: Record.keys(observe(begin)),
};

describe("a draft", () => {
  it.effect("follows the model through every kind of step", () => {
    const trace = recordByName(
      ...(["editRules", "save", "startLoad", "serve", "receive"] as const),
      ...(["finishLoad", "startLoad", "loseLoad", "startLoad"] as const),
      ...(["finishLoad", "editSwitch", "save", "loseRequest"] as const),
      ...(["othersSaveRules", "save", "serve", "receive"] as const),
      ...(["startLoad", "finishLoad", "takeOver", "save", "giveUp"] as const),
      ...(["serve", "startLoad", "finishLoad", "editRules"] as const),
      ...(["discard"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", {
        ...likeTheModel,
        requireAllActions: true,
      })
    );
  });

  it.effect("stays on the newer revision when the answer is late", () => {
    const trace = recordByName(
      ...(["editRules", "save", "editRules", "serve"] as const),
      ...(["othersSaveRules", "startLoad", "finishLoad"] as const),
      ...(["editSwitch", "receive"] as const)
    );

    return Effect.promise(() =>
      expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
    );
  });

  it.effect.prop(
    "follows the model, whatever happens",
    {
      picks: Schema.Array(Schema.Natural).check(
        Schema.isMinLength(20),
        Schema.isMaxLength(60)
      ),
    },
    ({ picks }) => {
      const trace = record(picks, (pick, possible) =>
        Arr.get(possible, pick % possible.length)
      );

      return Effect.promise(() =>
        expect(trace).toConformTo("spec/flag-drafts.spock", likeTheModel)
      );
    }
  );
});
