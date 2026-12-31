import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Str from "effect/String";

import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  keysOf,
  unwritten,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import {
  readDraft,
  writtenDraft,
} from "#dashboard/flag-config/drafts/stored/draft-text.ts";

import {
  changed,
  check,
  discarded,
  edited,
  hear,
  isAsking,
  isGone,
  isWarning,
  newPage,
  placeName,
  seenIn,
} from "./tab-page.ts";
import type { TabPage } from "./tab-page.ts";

/**
 * What two tabs of one browser show, and the texts that the browser keeps. `isDeleted` says whether the
 * flag is gone, `changes` counts how often that was different, and `hasWarned` whether the last sign-out
 * has warned the person.
 */
export interface TwoTabs {
  readonly changes: number;
  readonly hasWarned: boolean;
  readonly isDeleted: boolean;
  readonly session: Option.Option<string>;
  readonly stored: Readonly<Record<string, string>>;
  readonly tabs: Readonly<Record<string, Option.Option<TabPage>>>;
}

export const emptyBrowser: TwoTabs = {
  changes: 0,
  hasWarned: false,
  isDeleted: false,
  session: Option.none(),
  stored: {},
  tabs: { left: Option.none(), right: Option.none() },
};

const writtenAt = DateTime.makeUnsafe("2026-01-01T00:00:00Z");
const readAt = DateTime.makeUnsafe("2026-01-03T00:00:00Z");

const textsFor = ({ stored }: Pick<TwoTabs, "stored">, person: string) =>
  Rec.mapKeys(
    Rec.filter(stored, (_text, key) => Str.startsWith(keysOf(person).own)(key)),
    (key) => Str.slice(keysOf(person).own.length)(key)
  );

const storedFor = (world: Pick<TwoTabs, "stored">, person: string) =>
  Rec.getSomes(
    Rec.map(textsFor(world, person), (text) => readDraft(text, readAt))
  );

const goneMark = '"isMissing":true';

/** Whether the browser says that the flag of this person is gone. */
export const isMarked = (world: TwoTabs, person: string) =>
  Rec.some(textsFor(world, person), Str.includes(goneMark));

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
  const entries = { ...page.kept.entries, [placeName]: entry };
  const changes = unwritten({ entries, stored: page.kept.stored });
  const owned = Rec.mapKeys(changes, (at) => `${keysOf(page.person).own}${at}`);

  const stored = {
    ...Rec.filter(world.stored, (_text, key) => !Rec.has(owned, key)),
    ...Rec.getSomes(
      Rec.map(
        owned,
        Option.flatMap((draft) => writtenDraft(draft, writtenAt))
      )
    ),
  };

  const next = changed(page, {
    entries,
    stored: storedFor({ stored }, page.person),
  });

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
    ...world,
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

const canChange = (page: TabPage) => !page.isBehind && !isGone(page);

const edit =
  (tab: string, part: Parameters<typeof edited>[1]) => (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          canChange(page) &&
          !Arr.contains(seenIn(page), part) &&
          (Option.isNone(world.session) || isSignedIn(world, page))
      ),
      Option.map((page) =>
        write(world, tab, {
          page,
          entry: edited(page, part),
        })
      )
    );

const signIn = (tab: string, person: string) => (world: TwoTabs) =>
  Option.isNone(world.session)
    ? Option.some(show(world, tab, person))
    : Option.none();

const mark = (person: string) => (world: TwoTabs) =>
  Rec.isEmptyReadonlyRecord(textsFor(world, person)) || isMarked(world, person)
    ? Option.none()
    : Option.some({
        ...world,
        stored: Rec.map(world.stored, (text, key) =>
          Str.startsWith(keysOf(person).own)(key)
            ? Str.replace('"isMissing":false', goneMark)(text)
            : text
        ),
        tabs: tellOthers(world.tabs, "", (page) => page.person === person),
      });

const others = (isDeleted: boolean) => (world: TwoTabs) =>
  world.isDeleted === isDeleted
    ? Option.none()
    : Option.some({ ...world, isDeleted, changes: world.changes + 1 });

const inTab = (tab: string) => ({
  check: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter((page) => isAsking(page, `${world.changes}`)),
      Option.map(
        (page) =>
          ({
            ...world,
            tabs: {
              ...world.tabs,
              [tab]: Option.some(
                check(page, `${world.changes}`, world.isDeleted)
              ),
            },
          }) satisfies TwoTabs
      )
    ),
  close: (world: TwoTabs) =>
    Option.map(pageIn(world, tab), () => close(world, tab)),
  finish: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          canChange(page) &&
          isSignedIn(world, page) &&
          !Arr.isReadonlyArrayEmpty(seenIn(page))
      ),
      Option.map((page) =>
        write(world, tab, {
          page,
          entry: discarded(page),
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
        hasWarned: isWarning(page),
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
  checkLeft: left.check,
  checkRight: right.check,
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
  markAnn: mark("ann"),
  markBob: mark("bob"),
  openLeft: left.open,
  openRight: right.open,
  othersDelete: others(true),
  othersRestore: others(false),
  signInLeftAnn: signIn("left", "ann"),
  signInLeftBob: signIn("left", "bob"),
  signInRightAnn: signIn("right", "ann"),
  signInRightBob: signIn("right", "bob"),
  signOutLeft: left.signOut,
  signOutRight: right.signOut,
  turnAwayLeft: left.turnAway,
  turnAwayRight: right.turnAway,
} satisfies Record<string, (world: TwoTabs) => Option.Option<TwoTabs>>;

/** What a tab shows: whose page it is, and what that person changed. */
export const seenTab = (world: TwoTabs, page: TabPage) => ({
  asks: isAsking(page, `${world.changes}`),
  behind: page.isBehind,
  draft: seenIn(page),
  gone: isGone(page),
  person: page.person,
});

/** What the browser keeps for a person, as their next page would show it. */
export const keptFor = (world: TwoTabs, person: string) =>
  seenIn(hear(newPage(person), storedFor(world, person)));
