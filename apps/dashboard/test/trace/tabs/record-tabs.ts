import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { recordWorld } from "#test/trace/record-world.ts";

import {
  emptyBrowser,
  isMarked,
  keptFor,
  seenTab,
  tabActions,
} from "./stored-world.ts";
import type { TwoTabs } from "./stored-world.ts";

const people = ["ann", "bob"];

const observe = (world: TwoTabs) => ({
  deleted: world.isDeleted,
  marked: Arr.filter(people, (person) => isMarked(world, person)),
  session: Option.getOrNull(world.session),
  stored: Arr.map(people, (person) => [person, keptFor(world, person)]),
  tabs: Arr.map(Rec.toEntries(world.tabs), ([name, tab]) => [
    name,
    tab.pipe(
      Option.map((page) => seenTab(world, page)),
      Option.getOrNull
    ),
  ]),
  warned: world.hasWarned,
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
