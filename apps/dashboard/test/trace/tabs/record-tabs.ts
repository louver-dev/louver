import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { recordWorld } from "#test/trace/record-world.ts";

import { isMarked, keptFor } from "./stored-texts.ts";
import { emptyBrowser, tabActions } from "./stored-world.ts";
import type { TwoTabs } from "./stored-world.ts";
import { givenUpIn, isAsking, isGone, seenIn } from "./tab-page.ts";
import type { TabPage } from "./tab-page.ts";

const people = ["ann", "bob"];

const seenTab = (world: TwoTabs, page: TabPage) => ({
  asks: isAsking(page, `${world.changes}`),
  behind: page.isBehind,
  draft: seenIn(page),
  gone: isGone(page),
  leaving: Option.getOrNull(givenUpIn(page)),
  person: page.person,
});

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
