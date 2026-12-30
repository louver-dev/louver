import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import { SaveAnswer } from "#dashboard/flag-config/drafts/draft-step.ts";
import {
  hearStored,
  unwritten,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import type { KeptDraftsSchema } from "#dashboard/flag-config/drafts/kept-drafts.ts";

import type { Version } from "./draft-world.ts";

/**
 * One of the tabs. `request` is the save that the server has not seen yet, and `answer` is what it
 * said to it. In `late` are the answers that still come for saves that the tab has let go.
 */
export interface SavingTab {
  readonly answer: Option.Option<typeof SaveAnswer.Type>;
  readonly entry: DraftEntry;
  readonly isBehind: boolean;
  readonly isOpen: boolean;
  readonly late: readonly {
    readonly answer: typeof SaveAnswer.Type;
    readonly save: Version;
  }[];
  readonly loaded: Version;
  readonly request: Option.Option<Version>;
  readonly stored: (typeof KeptDraftsSchema.Type)["stored"];
}

/** Two tabs of one person, what the browser keeps for them, how often they wrote it, and the server. */
export interface SavingWorld {
  readonly saved: Version;
  readonly stored: (typeof KeptDraftsSchema.Type)["stored"];
  readonly strays: readonly Version[];
  readonly tabs: Readonly<Record<"left" | "right", SavingTab>>;
  readonly writes: number;
}

const place = "project/flags/flag/environment";

const others = { left: "right", right: "left" } as const;

/** The world after a tab has changed, with what it writes to the browser then. */
export const keep = (
  world: SavingWorld,
  name: keyof SavingWorld["tabs"],
  tab: SavingTab
) => {
  const drafts = unwritten({
    entries: { [place]: tab.entry },
    stored: tab.stored,
  });

  const other = world.tabs[others[name]];
  const isOver = Option.isNone(tab.entry.running);

  const next = {
    ...world,
    strays: isOver
      ? [...world.strays, ...Option.toArray(tab.request)]
      : world.strays,
    tabs: {
      ...world.tabs,
      [name]: isOver
        ? { ...tab, answer: Option.none(), request: Option.none() }
        : tab,
    },
  } satisfies SavingWorld;

  if (Rec.isEmptyReadonlyRecord(drafts)) {
    return next;
  }

  const stored = Rec.getSomes(drafts);

  return {
    ...next,
    stored,
    tabs: {
      ...next.tabs,
      [name]: { ...next.tabs[name], stored },
      [others[name]]: { ...other, isBehind: true },
    },
    writes: world.writes + 1,
  } satisfies SavingWorld;
};

/** The same, for all steps but the answer to the save that the tab waits for. That answer still comes when the tab has let the save go. */
export const goOn = (
  world: SavingWorld,
  name: keyof SavingWorld["tabs"],
  tab: SavingTab
) => {
  const { answer, entry } = world.tabs[name];

  const late = entry.running.pipe(
    Option.filter(
      ({ result }) =>
        Option.isNone(tab.entry.running) &&
        (Option.isSome(answer) || result.revision <= world.saved.revision)
    ),
    Option.map(({ result }) => ({
      answer: Option.getOrElse(answer, () =>
        SaveAnswer.Refused({ refusal: "conflict" })
      ),
      save: result,
    }))
  );

  return keep(world, name, {
    ...tab,
    late: Arr.dedupe([...tab.late, ...Option.toArray(late)]),
  });
};

/** The tab after it has heard what the browser keeps. */
export const hearIn = ({ stored }: SavingWorld, tab: SavingTab) => {
  const entries = hearStored(
    {
      entries: { [place]: tab.entry },
      isRestored: true,
      lists: {},
      stored: tab.stored,
      userId: Option.none(),
    },
    stored
  );

  return {
    ...tab,
    entry: Option.getOrElse(Rec.get(entries, place), () => emptyEntry),
    isBehind: false,
    stored,
  } satisfies SavingTab;
};

/** The draft that the browser keeps. */
export const keptIn = ({ stored }: Pick<SavingWorld, "stored">) =>
  Option.map(Rec.get(stored, place), (kept) => ({
    ...kept,
    field: Option.none(),
    past: [],
  }));
