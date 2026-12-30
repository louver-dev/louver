import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Str from "effect/String";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn } from "#dashboard/flag-config/draft.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import {
  hearStored,
  keysOf,
  unwritten,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import type { KeptDraftsSchema } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { editedFlag } from "#test/setup/flag-config.ts";

import { begin as flagWorld, hasRuleOn } from "./draft-world.ts";

/** What a tab shows. `isBehind` says that the browser has news that the tab has not heard yet. */
export interface TabPage {
  readonly isBehind: boolean;
  readonly kept: typeof KeptDraftsSchema.Type;
  readonly person: string;
}

/** What two tabs of one browser show, and what the browser keeps. */
export interface TwoTabs {
  readonly session: Option.Option<string>;
  readonly stored: (typeof KeptDraftsSchema.Type)["stored"];
  readonly tabs: Readonly<Record<string, Option.Option<TabPage>>>;
}

const place = "project/flags/flag/environment";

export const emptyBrowser: TwoTabs = {
  session: Option.none(),
  stored: {},
  tabs: { left: Option.none(), right: Option.none() },
};

const edits = {
  rules: ConfigEdit.PickedVariant({ place: Option.some("r1"), variant: "on" }),
  switch: ConfigEdit.Switched({ isOn: true }),
};

const entryIn = ({ entries }: typeof KeptDraftsSchema.Type) =>
  Rec.get(entries, place).pipe(Option.getOrElse(() => emptyEntry));

const editsIn = (entry: DraftEntry) =>
  Option.match(entry.draft, {
    onNone: () => [],
    onSome: (draft) => {
      const { finished } = changesIn(draft);

      return [
        ...(hasRuleOn(finished) ? ["rules"] : []),
        ...(finished.on ? ["switch"] : []),
      ];
    },
  });

const storedFor = ({ stored }: Pick<TwoTabs, "stored">, person: string) =>
  Rec.mapKeys(
    Rec.filter(stored, (_draft, key) =>
      Str.startsWith(keysOf(person).own)(key)
    ),
    (key) => Str.slice(keysOf(person).own.length)(key)
  );

const hear = (page: TabPage, now: (typeof KeptDraftsSchema.Type)["stored"]) =>
  ({
    ...page,
    isBehind: false,
    kept: {
      ...page.kept,
      entries: hearStored(page.kept, now),
      isRestored: true,
      stored: now,
    },
  }) satisfies TabPage;

const newPage = (person: string) =>
  ({
    isBehind: false,
    kept: {
      entries: {},
      isRestored: false,
      lists: {},
      stored: {},
      userId: Option.some(UserIdSchema.make(person)),
    },
    person,
  }) satisfies TabPage;

const tellOthers = (
  tabs: TwoTabs["tabs"],
  writer: string,
  isTold: (page: TabPage) => boolean
) =>
  Rec.map(tabs, (tab, name) =>
    Option.map(tab, (page) =>
      name !== writer && isTold(page) ? { ...page, isBehind: true } : page
    )
  );

const write = (
  world: TwoTabs,
  tab: string,
  { entry, page }: { readonly entry: DraftEntry; readonly page: TabPage }
) => {
  const entries = { ...page.kept.entries, [place]: entry };
  const changes = unwritten({ entries, stored: page.kept.stored });
  const owned = Rec.mapKeys(changes, (at) => `${keysOf(page.person).own}${at}`);

  const stored = {
    ...Rec.filter(world.stored, (_draft, key) => !Rec.has(owned, key)),
    ...Rec.getSomes(owned),
  };

  const next = {
    ...page,
    kept: {
      ...page.kept,
      entries,
      stored: storedFor({ stored }, page.person),
    },
  };

  return {
    ...world,
    stored,
    tabs: {
      ...tellOthers(
        world.tabs,
        tab,
        ({ person }) =>
          !Rec.isEmptyReadonlyRecord(changes) && person === page.person
      ),
      [tab]: Option.some(next),
    },
  } satisfies TwoTabs;
};

const show = (world: TwoTabs, tab: string, person: string) => {
  const stored = Rec.filter(
    world.stored,
    (_draft, key) => !keysOf(person).isOfOthers(key)
  );

  return {
    stored,
    session: Option.some(person),
    tabs: {
      ...tellOthers(world.tabs, tab, (page) => page.person !== person),
      [tab]: Option.some(hear(newPage(person), storedFor({ stored }, person))),
    },
  } satisfies TwoTabs;
};

const close = (world: TwoTabs, tab: string) =>
  ({
    ...world,
    tabs: { ...world.tabs, [tab]: Option.none() },
  }) satisfies TwoTabs;

const pageIn = (world: TwoTabs, tab: string) =>
  Option.flatten(Rec.get(world.tabs, tab));

const forget = (world: TwoTabs, tab: string, { person }: TabPage) =>
  ({
    ...world,
    stored: Rec.filter(
      world.stored,
      (_draft, key) => !Str.startsWith(keysOf(person).own)(key)
    ),
    tabs: {
      ...tellOthers(world.tabs, tab, (page) => page.person === person),
      [tab]: Option.none(),
    },
  }) satisfies TwoTabs;

const isSignedIn = ({ session }: TwoTabs, { person }: TabPage) =>
  Option.contains(session, person);

const edit = (tab: string, part: keyof typeof edits) => (world: TwoTabs) =>
  pageIn(world, tab).pipe(
    Option.filter(
      (page) =>
        !page.isBehind &&
        !Arr.contains(editsIn(entryIn(page.kept)), part) &&
        (Option.isNone(world.session) || isSignedIn(world, page))
    ),
    Option.map((page) =>
      write(world, tab, {
        page,
        entry: stepEntry(
          entryIn(page.kept),
          DraftStep.Edited({ edit: edits[part], flag: editedFlag }),
          flagWorld.saved
        ),
      })
    )
  );

const signIn = (tab: string, person: string) => (world: TwoTabs) =>
  Option.isNone(world.session)
    ? Option.some(show(world, tab, person))
    : Option.none();

const inTab = (tab: string) => ({
  close: (world: TwoTabs) =>
    Option.map(pageIn(world, tab), () => close(world, tab)),
  finish: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          !page.isBehind &&
          isSignedIn(world, page) &&
          !Arr.isReadonlyArrayEmpty(editsIn(entryIn(page.kept)))
      ),
      Option.map((page) =>
        write(world, tab, {
          page,
          entry: stepEntry(
            entryIn(page.kept),
            DraftStep.Discarded(),
            flagWorld.saved
          ),
        })
      )
    ),
  hear: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(({ isBehind }) => isBehind),
      Option.map(
        (page) =>
          ({
            ...world,
            tabs: {
              ...world.tabs,
              [tab]: Option.some(hear(page, storedFor(world, page.person))),
            },
          }) satisfies TwoTabs
      )
    ),
  open: (world: TwoTabs) =>
    Option.map(world.session, (person) => show(world, tab, person)),
  signOut: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter((page) => isSignedIn(world, page)),
      Option.map((page) => ({
        ...forget(world, tab, page),
        session: Option.none(),
      }))
    ),
  turnAway: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) => Option.isSome(world.session) && !isSignedIn(world, page)
      ),
      Option.map((page) => forget(world, tab, page))
    ),
});

const left = inTab("left");
const right = inTab("right");

/** What can happen next. Each one is nothing when it cannot happen now. */
export const tabActions = {
  closeLeft: left.close,
  closeRight: right.close,
  editLeftRules: edit("left", "rules"),
  editLeftSwitch: edit("left", "switch"),
  editRightRules: edit("right", "rules"),
  editRightSwitch: edit("right", "switch"),
  endSession: (world) =>
    Option.map(world.session, () => ({ ...world, session: Option.none() })),
  finishLeft: left.finish,
  finishRight: right.finish,
  hearLeft: left.hear,
  hearRight: right.hear,
  openLeft: left.open,
  openRight: right.open,
  signInLeftAnn: signIn("left", "ann"),
  signInLeftBob: signIn("left", "bob"),
  signInRightAnn: signIn("right", "ann"),
  signInRightBob: signIn("right", "bob"),
  signOutLeft: left.signOut,
  signOutRight: right.signOut,
  turnAwayLeft: left.turnAway,
  turnAwayRight: right.turnAway,
} satisfies Record<string, (world: TwoTabs) => Option.Option<TwoTabs>>;

const seenIn = (page: TabPage) => editsIn(entryIn(page.kept));

/** What a tab shows: whose page it is, and what that person changed. */
export const seenTab = (page: TabPage) => ({
  behind: page.isBehind,
  draft: seenIn(page),
  person: page.person,
});

/** What the browser keeps for a person, as their next page would show it. */
export const keptFor = (world: TwoTabs, person: string) =>
  seenIn(hear(newPage(person), storedFor(world, person)));
