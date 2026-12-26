import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { recordWorld } from "./record-world.ts";
import { emptyBrowser, keptFor, seenTab, tabActions } from "./stored-world.ts";
import type { TwoTabs } from "./stored-world.ts";

const observe = (world: TwoTabs) => ({
  session: Option.getOrNull(world.session),
  stored: Arr.map(["ann", "bob"], (person) => [person, keptFor(world, person)]),
  tabs: Arr.map(Rec.toEntries(world.tabs), ([name, tab]) => [
    name,
    tab.pipe(Option.map(seenTab), Option.getOrNull),
  ]),
});

const record = recordWorld({
  args: ["left", "right", "ann", "bob", "rules", "switch"],
  actions: tabActions,
  begin: emptyBrowser,
  observe,
});

/** Runs these steps in this order. */
export const recordTabs = (...steps: readonly (keyof typeof tabActions)[]) =>
  record(steps, (name) => Option.some(name));

/** Runs a step for each of the `picks`, which picks from the steps that are possible then. */
export const recordAnyTabs = (picks: readonly number[]) =>
  record(picks, (pick, possible) => Arr.get(possible, pick % possible.length));

/** How a trace has to follow the model. */
export const likeTheBrowser = {
  maxStutters: 0,
  model: "stored_drafts",
  requireFields: Rec.keys(observe(emptyBrowser)),
};
