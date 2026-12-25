import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import * as Str from "effect/String";
import { createTrace } from "vitest-spock";

import { changesIn } from "../../src/flag-config/draft.ts";
import type { Draft } from "../../src/flag-config/draft.ts";
import { Outcome } from "../../src/flags/drafts/draft-entry.ts";
import { actions, begin, hasRuleOn } from "./draft-world.ts";
import type { Version, World } from "./draft-world.ts";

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

const observe = (world: World) => {
  const { entry, loaded, loading, saved } = world;
  const { draft, outcome, running, unanswered } = entry;

  return {
    deleted: world.isDeleted,
    loading: loading.pipe(Option.map(versionOf), Option.getOrNull),
    page: {
      away: world.isAway,
      discarded: outcome.pipe(
        Option.filter(Outcome.guards.Discarded),
        Option.map((discarded) => draftOf(discarded.draft)),
        Option.getOrNull
      ),
      draft: draft.pipe(Option.map(draftOf), Option.getOrNull),
      failed: Option.exists(outcome, Outcome.guards.Refused),
      gone: entry.isMissing,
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
      stuck: false,
      unanswered: Arr.dedupe(
        Arr.map(unanswered, ({ result }) => requestOf(result))
      ),
    },
    saved: versionOf(saved),
  };
};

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

    return Option.match(pick(step, possible), {
      onNone: () => world,
      onSome: (name) => {
        const next = Option.getOrThrow(actions[name](world));

        const { action = "", part } =
          nameParts.exec(Str.camelToSnake(name))?.groups ?? {};

        trace.step(action, Arr.fromNullishOr(part), observe(next));

        return next;
      },
    });
  });

  return trace;
};

/** Runs these steps in this order. */
export const recordByName = (...steps: readonly Step[]) =>
  record(steps, (name) => Option.some(name));

/**
 * Runs a step for each of the `picks`, which picks from the steps that are possible then. Nobody
 * deletes the flag before the last ten, because the page never shows it again.
 */
export const recordAnything = (picks: readonly number[]) =>
  record(
    Arr.map(picks, (pick, index) => ({
      canDelete: index >= picks.length - 10,
      pick,
    })),
    ({ canDelete, pick }, possible) => {
      const steps = Arr.filter(
        possible,
        (name) => canDelete || name !== "othersDelete"
      );

      return Arr.get(steps, pick % steps.length);
    }
  );

/** How a trace has to follow the model. */
export const likeTheModel = {
  maxStutters: 0,
  model: "drafts",
  requireFields: Record.keys(observe(begin)),
};
