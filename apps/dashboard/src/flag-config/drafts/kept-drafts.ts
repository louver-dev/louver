import { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashSet from "effect/HashSet";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

import { DraftSchema } from "#dashboard/flag-config/draft.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { AllDraftsSchema } from "./all-drafts.ts";
import { DraftEntrySchema, emptyEntry, isUnsaved } from "./draft-entry.ts";
import type { DraftEntry } from "./draft-entry.ts";
import { canArriveAfter } from "./draft-step.ts";

const { base, config, firstVariant } = DraftSchema.fields;
const { flagKey, isMissing, unanswered } = DraftEntrySchema.fields;

const StoredDraftSchema = Schema.Struct({
  base,
  config,
  firstVariant,
  flagKey,
  isMissing,
  unanswered,
});

const ListSchema = Schema.Struct({
  environmentIds: Schema.Array(Schema.String),
  ids: Schema.Array(Schema.String),
});

/**
 * The drafts of a tab, and what the browser keeps of them. `lists` are the last flags and segments
 * that the page has loaded, `stored` is what the browser has, as far as the tab knows: all but the
 * history for "undo", and `userId` is whose drafts these are. `isRestored` says that the browser has told what it has for them.
 */
export const KeptDraftsSchema = Schema.Struct({
  ...AllDraftsSchema.fields,
  lists: Schema.Record(Schema.String, ListSchema),
  stored: Schema.Record(Schema.String, StoredDraftSchema),
  userId: Schema.Option(UserSchema.fields.id),
});

type StoredDraft = Option.Option<typeof StoredDraftSchema.Type>;

const openSaves = ({
  base: { revision },
  unanswered: saves,
}: Pick<Option.Option.Value<StoredDraft>, "base" | "unanswered">) =>
  Arr.filter(saves, canArriveAfter(revision));

const storedOf = (entry: DraftEntry) =>
  entry.draft.pipe(
    Option.map((draft) => ({
      base: draft.base,
      config: draft.config,
      firstVariant: draft.firstVariant,
      flagKey: entry.flagKey,
      isMissing: entry.isMissing,
      unanswered: openSaves({
        base: draft.base,
        unanswered: [...entry.unanswered, ...Option.toArray(entry.running)],
      }),
    })),
    Option.filter(
      ({ unanswered: open }) =>
        isUnsaved(entry) || Arr.isReadonlyArrayNonEmpty(open)
    )
  ) satisfies StoredDraft;

type Saves = DraftEntry["unanswered"];

const countIn = (saves: Saves, save: Saves[number]) =>
  Arr.countBy(saves, (each) => Equal.equals(each, save));

const areSameSaves = (left: Saves, right: Saves) =>
  left.length === right.length &&
  Arr.every(left, (save) => countIn(left, save) === countIn(right, save));

const isSame = Option.makeEquivalence<Option.Option.Value<StoredDraft>>(
  (one, other) =>
    Equal.equals({ ...one, unanswered: [] }, { ...other, unanswered: [] }) &&
    areSameSaves(openSaves(one), openSaves(other))
);

const differences = (
  before: (typeof KeptDraftsSchema.Type)["stored"],
  now: (typeof KeptDraftsSchema.Type)["stored"]
) =>
  Rec.fromIterableWith(
    Arr.filter(
      Rec.keys({ ...before, ...now }),
      (place) => !isSame(Rec.get(before, place), Rec.get(now, place))
    ),
    (place) => [place, Rec.get(now, place)]
  );

/** Under which keys the browser keeps drafts in this installation. After `own` comes the name of the place. */
export const keysOf = (owner: string) => {
  const installation = `louver:draft:${AppRoute.Home.href()}:`;
  const own = `${installation}${owner}:`;

  return {
    isOfOthers: (key: string) =>
      Str.startsWith(installation)(key) && !Str.startsWith(own)(key),
    own,
  };
};

/**
 * What the browser has to write: a draft, or nothing where it has to remove one. Nobody hears the
 * answer to a running save on the next page, so the browser keeps it as a save without an answer. A
 * save is over once the draft stands on its revision or a later one, also while a tab still waits
 * for the answer.
 */
export const unwritten = ({
  entries,
  stored,
}: Pick<typeof KeptDraftsSchema.Type, "entries" | "stored">) =>
  differences(stored, Rec.getSomes(Rec.map(entries, storedOf)));

/** Whether something would get lost if the tab closed now, because the browser could not keep it. */
export const isAtRisk = (
  tab: Pick<typeof KeptDraftsSchema.Type, "entries" | "stored">
) =>
  Rec.some(unwritten(tab), (_draft, place) =>
    Option.exists(
      Rec.get(tab.entries, place),
      (entry) => !entry.isMissing && isUnsaved(entry)
    )
  );

/** The tab after the page has loaded a list: every draft of something that is not on it is out of sight. */
export const markMissing = (
  { entries, lists }: Pick<typeof KeptDraftsSchema.Type, "entries" | "lists">,
  shelf: string,
  list: typeof ListSchema.Type
) => {
  const known = HashSet.fromIterable(
    Arr.cartesianWith(
      list.ids,
      list.environmentIds,
      (id, environmentId) => `${shelf}${id}/${environmentId}`
    )
  );

  return {
    entries: Rec.map(entries, (entry, place) =>
      Str.startsWith(shelf)(place)
        ? { ...entry, isMissing: !HashSet.has(known, place) }
        : entry
    ),
    lists: Rec.set(lists, shelf, list),
  };
};

const heardSaves = (
  running: DraftEntry["running"],
  known: Option.Option.Value<StoredDraft>
) => {
  const own = Option.flatMap(running, (save) =>
    Arr.findFirstIndex(known.unanswered, (each) => Equal.equals(each, save))
  );

  return {
    running: Option.filter(
      running,
      (save) => Option.isSome(own) || !canArriveAfter(known.base.revision)(save)
    ),
    unanswered: Option.match(own, {
      onNone: () => known.unanswered,
      onSome: (index) => Arr.remove(known.unanswered, index),
    }),
  };
};

const replaced = (entry: DraftEntry, stored: StoredDraft) =>
  Option.match(stored, {
    onNone: () =>
      ({
        ...entry,
        draft: Option.none(),
        outcome: Option.none(),
        unanswered: [],
      }) satisfies DraftEntry,
    onSome: (known) =>
      ({
        ...entry,
        draft: Option.some({
          base: known.base,
          config: known.config,
          field: Option.none(),
          firstVariant: known.firstVariant,
          past: [],
        }),
        flagKey: known.flagKey,
        isMissing: known.isMissing,
        newest: Option.none(),
        outcome: Option.none(),
        ...heardSaves(entry.running, known),
      }) satisfies DraftEntry,
  });

const heardAt = (entry: DraftEntry, stored: StoredDraft) =>
  isSame(storedOf(entry), stored) ? entry : replaced(entry, stored);

/**
 * The entries of a tab when it hears what the browser keeps `now`. The browser wins: a tab takes
 * the draft and the saves that can still arrive as they are, so it has nothing to write in return,
 * and all tabs agree. For a new tab, that is from the last page, and the lists that it has loaded
 * already count. An entry with a draft from there has no `newest` until the page tells it again
 * what it has loaded.
 */
export const hearStored = (
  { entries, isRestored, lists, stored }: typeof KeptDraftsSchema.Type,
  now: (typeof KeptDraftsSchema.Type)["stored"]
) => {
  const heard = Rec.reduce(
    differences(stored, now),
    entries,
    (known, draft, place) =>
      Rec.set(
        known,
        place,
        heardAt(
          Rec.get(known, place).pipe(Option.getOrElse(() => emptyEntry)),
          draft
        )
      )
  );

  return isRestored
    ? heard
    : Rec.reduce(lists, { entries: heard, lists }, (known, list, shelf) =>
        markMissing(known, shelf, list)
      ).entries;
};
