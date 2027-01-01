import * as Arr from "effect/Array";
import * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Str from "effect/String";

import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import { unwritten } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import { keysOf } from "#dashboard/flag-config/drafts/stored/browser-drafts.ts";
import {
  isForgotten,
  writtenDraft,
} from "#dashboard/flag-config/drafts/stored/draft-text.ts";

import { goneMark, isMarked, storedFor, textsFor } from "./stored-texts.ts";
import type { Browser } from "./stored-texts.ts";
import {
  changed,
  check,
  discarded,
  edited,
  hear,
  isAsking,
  isGone,
  isWarning,
  leaving,
  newPage,
  placeName,
  seenIn,
} from "./tab-page.ts";
import type { TabPage } from "./tab-page.ts";

/**
 * What two tabs of one browser show, and the texts that the browser keeps. `isDeleted` says whether the
 * flag is gone, `changes` counts how often that was different, `hasWarned` whether the last sign-out
 * has warned the person, and `seconds` how late it is.
 */
export interface TwoTabs extends Browser {
  readonly changes: number;
  readonly hasWarned: boolean;
  readonly isDeleted: boolean;
  readonly seconds: number;
  readonly session: Option.Option<string>;
  readonly tabs: Readonly<Record<string, Option.Option<TabPage>>>;
}

export const emptyBrowser: TwoTabs = {
  changes: 0,
  hasWarned: false,
  isDeleted: false,
  seconds: 0,
  session: Option.none(),
  stored: {},
  tabs: { left: Option.none(), right: Option.none() },
};

const start = DateTime.makeUnsafe("2026-01-01T00:00:00Z");

const timeIn = ({ seconds }: TwoTabs) => DateTime.add(start, { seconds });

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
        Option.flatMap((draft) => writtenDraft(draft, timeIn(world)))
      )
    ),
  };

  const next = changed(page, {
    entries,
    stored: storedFor({ stored }, page.person),
  });

  return {
    ...world,
    seconds: world.seconds + 1,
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

const openPage = (world: TwoTabs, tab: string, person: string) => {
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

const show = (world: TwoTabs, tab: string, page: TabPage) =>
  ({
    ...world,
    tabs: { ...world.tabs, [tab]: Option.some(page) },
  }) satisfies TwoTabs;

const pageIn = (world: TwoTabs, tab: string) =>
  Option.flatten(Rec.get(world.tabs, tab));

const forget = (
  world: TwoTabs,
  tab: string,
  { person: owner, signOut }: Pick<TabPage, "person" | "signOut">
) => {
  const stored = Rec.filter(
    world.stored,
    (text, key) => !isForgotten({ key, text }, { owner, signOut })
  );

  return {
    ...world,
    stored,
    tabs: {
      ...tellOthers(
        world.tabs,
        tab,
        ({ person }) =>
          person === owner && Rec.size(stored) < Rec.size(world.stored)
      ),
      [tab]: Option.none(),
    },
  } satisfies TwoTabs;
};

const isSignedIn = ({ session }: TwoTabs, { person }: TabPage) =>
  Option.contains(session, person);

const canChange = (page: TabPage) =>
  !page.isBehind && !isGone(page) && Option.isNone(page.signOut);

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
        write(world, tab, { page, entry: edited(page, part) })
      )
    );

const signIn = (tab: string, person: string) => (world: TwoTabs) =>
  Option.isNone(world.session)
    ? Option.some(openPage(world, tab, person))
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
      Option.map((page) =>
        show(world, tab, check(page, `${world.changes}`, world.isDeleted))
      )
    ),
  close: (world: TwoTabs) =>
    Option.map(pageIn(world, tab), () => ({
      ...world,
      tabs: { ...world.tabs, [tab]: Option.none() },
    })),
  finish: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          canChange(page) &&
          isSignedIn(world, page) &&
          !Arr.isReadonlyArrayEmpty(seenIn(page))
      ),
      Option.map((page) => write(world, tab, { page, entry: discarded(page) }))
    ),
  hear: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(({ isBehind }) => isBehind),
      Option.map((page) =>
        show(world, tab, hear(page, storedFor(world, page.person)))
      )
    ),
  open: (world: TwoTabs) =>
    Option.map(world.session, (person) => openPage(world, tab, person)),
  leave: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          Option.isSome(page.signOut) &&
          (Option.isNone(world.session) || isSignedIn(world, page))
      ),
      Option.map((page) => ({
        ...forget(world, tab, page),
        session: Option.none(),
      }))
    ),
  signOut: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) =>
          !page.isBehind &&
          isSignedIn(world, page) &&
          Option.isNone(page.signOut)
      ),
      Option.map((page) => ({
        ...show(world, tab, leaving(page, timeIn(world))),
        hasWarned: isWarning(page),
        seconds: world.seconds + 1,
      }))
    ),
  stay: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter((page) => Option.isSome(page.signOut)),
      Option.map((page) =>
        show(world, tab, { ...page, signOut: Option.none() })
      )
    ),
  turnAway: (world: TwoTabs) =>
    pageIn(world, tab).pipe(
      Option.filter(
        (page) => Option.isSome(world.session) && !isSignedIn(world, page)
      ),
      Option.map(({ person }) =>
        forget(world, tab, { person, signOut: Option.none() })
      )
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
  leaveLeft: left.leave,
  leaveRight: right.leave,
  signInLeftAnn: signIn("left", "ann"),
  signInLeftBob: signIn("left", "bob"),
  signInRightAnn: signIn("right", "ann"),
  signInRightBob: signIn("right", "bob"),
  signOutLeft: left.signOut,
  signOutRight: right.signOut,
  stayLeft: left.stay,
  stayRight: right.stay,
  turnAwayLeft: left.turnAway,
  turnAwayRight: right.turnAway,
} satisfies Record<string, (world: TwoTabs) => Option.Option<TwoTabs>>;
