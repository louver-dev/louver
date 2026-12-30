import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Record from "effect/Record";

import { changesIn } from "../../src/flag-config/draft.ts";
import type { Draft } from "../../src/flag-config/draft.ts";
import { Outcome } from "../../src/flag-config/drafts/draft-entry.ts";
import { actions, begin, hasRuleOn } from "./draft-world.ts";
import type { Version, World } from "./draft-world.ts";
import { recordWorld } from "./record-world.ts";

const partsOf = (config: FlagConfig) => [
  ["rules", hasRuleOn(config)],
  ["switch", config.on],
];

/** What a trace has of a version. */
export const versionOf = ({ config, revision }: Version) => ({
  config: partsOf(config),
  revision,
});

/** What a trace has of a draft. */
export const seenDraft = (draft: Draft) => ({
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
        Option.map((discarded) => seenDraft(discarded.draft)),
        Option.getOrNull
      ),
      draft: draft.pipe(Option.map(seenDraft), Option.getOrNull),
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

/** The name of a step in a trace. */
export type Step = keyof typeof actions;

const record = recordWorld({
  args: ["rules", "switch"],
  actions,
  begin,
  observe,
});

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
