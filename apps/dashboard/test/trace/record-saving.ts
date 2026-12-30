import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import type { DraftEntry } from "../../src/flag-config/drafts/draft-entry.ts";
import { SaveAnswer } from "../../src/flag-config/drafts/draft-step.ts";
import { configShown, hasRuleOn } from "./draft-world.ts";
import { seenDraft, versionOf } from "./record-draft.ts";
import { recordWorld } from "./record-world.ts";
import { keptIn } from "./saving-browser.ts";
import type { SavingTab, SavingWorld } from "./saving-browser.ts";
import { beginSaving, savingActions } from "./saving-world.ts";

type Saves = DraftEntry["unanswered"];

const savesOf = (saves: Saves) =>
  Arr.map(Arr.dedupe(saves), (save) => [
    versionOf(save.result),
    Arr.countBy(saves, (each) => Equal.equals(each, save)),
  ]);

const seenAnswer = SaveAnswer.match({
  Refused: () => "Refused",
  Saved: () => "Saved",
});

const seenIn = ({ answer, entry, isBehind, isOpen, late }: SavingTab) => ({
  answer: Option.match(answer, {
    onNone: () => "Waiting",
    onSome: seenAnswer,
  }),
  behind: isBehind,
  draft: entry.draft.pipe(Option.map(seenDraft), Option.getOrNull),
  late: Arr.map(late, (each) => ({
    answer: seenAnswer(each.answer),
    save: versionOf(each.save),
  })),
  newest: entry.newest.pipe(Option.map(versionOf), Option.getOrNull),
  open: isOpen,
  running: entry.running.pipe(
    Option.map(({ result }) => versionOf(result)),
    Option.getOrNull
  ),
  unanswered: savesOf(entry.unanswered),
});

const observe = (world: SavingWorld) => ({
  saved: versionOf(world.saved),
  stored: keptIn(world).pipe(
    Option.map((kept) => ({
      draft: seenDraft(kept),
      unanswered: savesOf(kept.unanswered),
    })),
    Option.getOrNull
  ),
  strays: Arr.map(
    Arr.filter(
      Arr.dedupe(world.strays),
      ({ revision }) => revision > world.saved.revision
    ),
    (save) => versionOf(save)
  ),
  tabs: Arr.map(Rec.toEntries(world.tabs), ([name, tab]) => [
    name,
    seenIn(tab),
  ]),
});

/** The name of a step in a trace of two tabs. */
export type SavingStep = keyof typeof savingActions;

const record = recordWorld({
  args: ["left", "right", "rules", "switch"],
  actions: savingActions,
  begin: beginSaving,
  observe,
});

/** Runs these steps in this order. */
export const recordSaving = (...steps: readonly SavingStep[]) =>
  record(steps, (name) => Option.some(name));

/** Runs a step for each of the `picks`, which picks from the steps that are possible then. */
export const recordAnySaving = (picks: readonly number[]) =>
  record(picks, (pick, possible) => Arr.get(possible, pick % possible.length));

const shownIn = (tab: SavingTab) => {
  const config = configShown(tab);

  return { hasRule: hasRuleOn(config), isOn: config.on };
};

const mostWrites = 100;

const hearAll = (world: SavingWorld): SavingWorld =>
  savingActions.hearLeft(world).pipe(
    Option.orElse(() => savingActions.hearRight(world)),
    Option.filter(({ writes }) => writes < mostWrites),
    Option.match({ onNone: () => world, onSome: hearAll })
  );

const play = (steps: readonly SavingStep[]) =>
  Arr.reduce(steps, beginSaving, (world, step) =>
    savingActions[step](world).pipe(Option.getOrThrow, hearAll)
  );

/** What both tabs show after these steps, and how often they wrote the draft. After each step, they hear of each other until they are quiet, or until they have written a hundred times. */
export const playSaving = (...steps: readonly SavingStep[]) => {
  const { tabs, writes } = play(steps);

  return { left: shownIn(tabs.left), right: shownIn(tabs.right), writes };
};

/** How often the tabs write after these steps when the draft in the browser still lists the save that led to its revision. A tab with an older version of the app writes it like that. */
export const writesAfterOldTab = (...steps: readonly SavingStep[]) => {
  const world = play(steps);

  const { writes } = hearAll({
    ...world,
    stored: Rec.map(world.stored, (kept) => ({
      ...kept,
      unanswered: [{ before: beginSaving.saved.config, result: kept.base }],
    })),
    tabs: Rec.map(world.tabs, (tab) => ({ ...tab, isBehind: true })),
  });

  return writes - world.writes;
};

/** How a trace has to follow the model. Nothing that is still in progress is left out. */
export const likeTheTabs = {
  maxStutters: 0,
  model: "drafts_in_tabs",
  requireFields: Rec.keys(observe(beginSaving)),
};
