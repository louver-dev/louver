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

export const {
  like: likeTheBrowser,
  recordAny: recordAnyTabs,
  recordSteps: recordTabs,
} = recordWorld({
  args: ["left", "right", "ann", "bob", "rules", "switch"],
  actions: tabActions,
  begin: emptyBrowser,
  model: "stored_drafts",
  observe,
});
