import { UserIdSchema } from "@louver/contracts/user/user";
import type * as DateTime from "effect/DateTime";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { changesIn } from "#dashboard/flag-config/draft.ts";
import { keyOf } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { emptyEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import type { DraftEntry } from "#dashboard/flag-config/drafts/draft-entry.ts";
import {
  DraftStep,
  stepEntry,
} from "#dashboard/flag-config/drafts/draft-step.ts";
import { hasDrafts } from "#dashboard/flag-config/drafts/drafts.ts";
import {
  hearChecked,
  hearStored,
  unwritten,
} from "#dashboard/flag-config/drafts/kept-drafts.ts";
import type { KeptDraftsSchema } from "#dashboard/flag-config/drafts/kept-drafts.ts";
import type { SignOutSchema } from "#dashboard/flag-config/drafts/stored/draft-text.ts";
import { questionAbout } from "#dashboard/flags/queries/existing-places.ts";
import { place as flagPlace } from "#test/setup/draft-stories.ts";
import { editedFlag } from "#test/setup/flag-config.ts";
import { begin as flagWorld, hasRuleOn } from "#test/trace/draft-world.ts";

/** What a tab shows. `answered` is the last question about the flag that got an answer, `signOut` what the person gives up with the sign-out that still runs, and `isBehind` says that the browser has news that the tab has not heard yet. */
export interface TabPage {
  readonly answered: Option.Option<ReturnType<typeof questionAbout>>;
  readonly isBehind: boolean;
  readonly kept: typeof KeptDraftsSchema.Type;
  readonly person: string;
  readonly signOut: Option.Option<typeof SignOutSchema.Type>;
}

/** The name of the only place that has a draft. */
export const placeName = keyOf(flagPlace);

const edits = {
  rules: ConfigEdit.PickedVariant({ place: Option.some("r1"), variant: "on" }),
  switch: ConfigEdit.Switched({ isOn: true }),
};

const entryIn = ({ entries }: typeof KeptDraftsSchema.Type) =>
  Rec.get(entries, placeName).pipe(Option.getOrElse(() => emptyEntry));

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

/** What the person changed in the tab, as far as it knows. */
export const seenIn = (page: TabPage) => editsIn(entryIn(page.kept));

/** Whether the server has told the tab that the flag is gone. */
export const isGone = (page: TabPage) => entryIn(page.kept).isMissing;

/** The entry of the tab after a change of this part. */
export const edited = (page: TabPage, part: keyof typeof edits) =>
  stepEntry(
    entryIn(page.kept),
    DraftStep.Edited({ edit: edits[part], flag: editedFlag }),
    flagWorld.saved
  );

/** The entry of the tab after the person has discarded the draft. */
export const discarded = (page: TabPage) =>
  stepEntry(entryIn(page.kept), DraftStep.Discarded(), flagWorld.saved);

/** A tab that has not heard anything yet. */
export const newPage = (person: string) =>
  ({
    answered: Option.none(),
    isBehind: false,
    kept: {
      entries: {},
      isRestored: false,
      stored: {},
      userId: Option.some(UserIdSchema.make(person)),
    },
    signOut: Option.none(),
    person,
  }) satisfies TabPage;

const questionOf = (page: TabPage, version: string) =>
  questionAbout(page.kept, { version, projectId: flagPlace.projectId });

/** Whether the tab asks the server for the flag in this version of the project. */
export const isAsking = (page: TabPage, version: string) => {
  const question = questionOf(page, version);

  return question !== undefined && !Option.contains(page.answered, question);
};

/** The tab with another entry for the flag, and with what the browser keeps then. A tab without a draft has no question, so it asks again for the next one. */
export const changed = (
  page: TabPage,
  kept: Pick<TabPage["kept"], "entries" | "stored">
) => {
  const next = { ...page, kept: { ...page.kept, ...kept, isRestored: true } };

  return {
    ...next,
    answered: Option.filter(
      page.answered,
      () => questionOf(next, "") !== undefined
    ),
  } satisfies TabPage;
};

/** The tab while it waits for the answer to a sign-out that has started at this time. */
export const leaving = (page: TabPage, startedAt: DateTime.Utc) =>
  ({
    ...page,
    signOut: Option.some({
      drafts: Rec.getSomes(
        unwritten({ entries: page.kept.entries, stored: {} })
      ),
      startedAt,
    }),
  }) satisfies TabPage;

/** What the person gives up with the sign-out that still runs. */
export const givenUpIn = (page: TabPage) =>
  Option.map(page.signOut, ({ drafts }) =>
    seenIn(hear(newPage(page.person), drafts))
  );

/** Whether the tab warns the person that the draft gets lost at the sign-out. */
export const isWarning = (page: TabPage) => hasDrafts(page.kept);

/** The tab after the server has told it whether the flag is there, in this version of the project. */
export const check = (page: TabPage, version: string, isDeleted: boolean) =>
  ({
    ...page,
    answered: Option.some(questionOf(page, version)),
    kept: {
      ...page.kept,
      entries: hearChecked(page.kept.entries, {
        checked: [placeName],
        existing: isDeleted ? [] : [placeName],
      }),
    },
  }) satisfies TabPage;

/** The tab after it has heard what the browser keeps for its person. */
export const hear = (page: TabPage, now: TabPage["kept"]["stored"]) =>
  ({
    ...changed(page, { entries: hearStored(page.kept, now), stored: now }),
    isBehind: false,
  }) satisfies TabPage;
