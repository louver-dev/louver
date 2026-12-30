import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as HashMap from "effect/HashMap";
import * as HashSet from "effect/HashSet";
import * as MutableHashMap from "effect/MutableHashMap";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Rec from "effect/Record";

import { rankOf } from "#contracts/flag/rank.ts";
import { isSearch } from "#contracts/flag/search.ts";
import { FlagStateSchema, servingIn } from "#contracts/flag/serving.ts";
import type { Flag, FlagState, Serving } from "#contracts/flag/serving.ts";
import type { EnvironmentId } from "#contracts/id.ts";
import { unknownPerson } from "#contracts/user/unknown-person.ts";

import { nameOrder } from "./name-order.ts";
import { FilterNameSchema, arrangementOf } from "./question.ts";
import type { FlagQuestion } from "./question.ts";

type FilterName = typeof FilterNameSchema.Type;

/** All flags of a project, and the names of the people who look after them or changed them. Pass the same object again as long as nothing in it changed, because it remembers what it sorted. */
export interface KnownFlags {
  readonly flags: readonly Flag[];
  readonly names: ReadonlyMap<string, string>;
}

/** A flag that fits a search, with what it serves in the environment. */
export interface FoundFlag {
  readonly flag: Flag;
  readonly maintainer: string;
  /** The place of its name among all names. Equal names have the same place. */
  readonly place: number;
  readonly rank: number;
  readonly serving: Serving;
}

type NamedFlag = Omit<FoundFlag, "rank" | "serving">;

/** Finds the name of a person. Nobody has an empty name. */
export const nameIn =
  ({ names }: KnownFlags, language: FlagQuestion["language"]) =>
  (userId: string | null) =>
    userId === null ? "" : (names.get(userId) ?? unknownPerson[language]);

const placesOf = (texts: readonly string[], order: Order.Order<string>) => {
  const sorted = Arr.sort(Arr.dedupe(texts), order);

  const [, places] = Arr.mapAccum(
    sorted,
    { before: Option.none<string>(), place: 0 },
    ({ before, place }, text) => {
      const next = Option.exists(before, (other) => order(other, text) === 0)
        ? place
        : place + 1;

      return [
        { before: Option.some(text), place: next },
        [text, next] as const,
      ];
    }
  );

  return HashMap.fromIterable(places);
};

const sortIn = (known: KnownFlags, language: FlagQuestion["language"]) => {
  const { flags } = known;
  const order = nameOrder(language);
  const nameOf = nameIn(known, language);

  const names = placesOf(
    Arr.map(flags, ({ name }) => name),
    order
  );

  const named: readonly NamedFlag[] = Arr.sortBy(
    Order.mapInput(Order.Number, ({ place }: NamedFlag) => place),
    Order.mapInput(Order.String, ({ flag }: NamedFlag) => flag.key)
  )(
    Arr.map(flags, (flag) => ({
      flag,
      maintainer: nameOf(flag.maintainerId),
      place: HashMap.get(names, flag.name).pipe(Option.getOrElse(() => 0)),
    }))
  );

  const maintainers = Arr.dedupe(
    Arr.map(flags, ({ maintainerId }) => maintainerId ?? "")
  );

  const tags = Arr.dedupe(Arr.flatMap(flags, (flag) => flag.tags));

  const places = placesOf(
    [...tags, ...Arr.map(named, ({ maintainer }) => maintainer)],
    order
  );

  return {
    named,
    places,
    maintainers: Arr.sortBy(
      Order.mapInput(Order.Boolean, (id: string) => id === ""),
      Order.mapInput(order, nameOf)
    )(maintainers),
    tags: Arr.sort(tags, order),
  };
};

const sortings = {
  de: Fn.memoize((known: KnownFlags) => sortIn(known, "de")),
  en: Fn.memoize((known: KnownFlags) => sortIn(known, "en")),
};

const servingsOf = Fn.memoize((_: Flag) =>
  MutableHashMap.empty<EnvironmentId, Serving>()
);

const servingOf = (flag: Flag, environmentId: EnvironmentId) => {
  const known = servingsOf(flag);

  return MutableHashMap.get(known, environmentId).pipe(
    Option.getOrElse(() => {
      const serving = servingIn(flag, environmentId);

      if (
        Arr.some(
          flag.environments,
          (own) => own.environmentId === environmentId
        )
      ) {
        MutableHashMap.set(known, environmentId, serving);
      }

      return serving;
    })
  );
};

const valuesOf = {
  maintainer: ({ flag }: FoundFlag) => [flag.maintainerId ?? ""],
  state: ({ serving }: FoundFlag) => [serving.state],
  tag: ({ flag }: FoundFlag) => flag.tags,
} satisfies Record<FilterName, (row: FoundFlag) => readonly string[]>;

const reached = ({ serving: { shares, state } }: FoundFlag) =>
  state === "new"
    ? undefined
    : Num.sumAll(
        Arr.map(shares, ({ share, tone }) => (tone === "stone" ? 0 : share))
      );

const sortRows = (
  rows: readonly FoundFlag[],
  [direction, column]: FlagQuestion["sort"],
  places: HashMap.HashMap<string, number>
) => {
  const placeOf = (text: string) =>
    HashMap.get(places, text).pipe(Option.getOrUndefined);

  const values = {
    auto: ({ rank }) => rank,
    changed: ({ serving }) => serving.changedAt.getTime(),
    maintainer: ({ flag, maintainer }) =>
      flag.maintainerId === null ? undefined : placeOf(maintainer),
    name: ({ place }) => place,
    share: reached,
    tag: ({ flag: { tags } }) =>
      tags[0] === undefined ? undefined : placeOf(tags[0]),
  } satisfies Record<typeof column, (row: FoundFlag) => number | undefined>;

  const numberOf: (row: FoundFlag) => number | undefined = values[column];
  const sign = direction === "-" && column !== "auto" ? -1 : 1;

  const placed = Arr.map(rows, (row) => {
    const value = numberOf(row);

    return { place: value === undefined ? Infinity : value * sign, row };
  });

  return Arr.map(
    Arr.sort(
      placed,
      Order.mapInput(
        Order.Number,
        ({ place }: (typeof placed)[number]) => place
      )
    ),
    ({ row }) => row
  );
};

/**
 * The flags of a project that answer a question, in order and in groups. A list without groups has
 * one group without a state. `beyond` counts the flags that only the search finds.
 *
 * `optionsOf` gives all values of a filter, and for each of them how many flags a person gets with
 * it: the ones that fit the search and the other filters. A picked value that no flag has comes last.
 */
export const arrangeFlags = (known: KnownFlags, question: FlagQuestion) => {
  const { environmentId, language, query } = question;
  const { maintainers, named, places, tags } = sortings[language](known);
  const { isGrouped, sort } = arrangementOf(question);
  const rankIn = rankOf(query);

  const found: readonly FoundFlag[] = Arr.getSomes(
    Arr.map(named, (row) =>
      Option.map(rankIn(row), (rank) => ({
        ...row,
        rank,
        serving: servingOf(row.flag, environmentId),
      }))
    )
  );

  const picked: Readonly<Record<FilterName, HashSet.HashSet<string>>> = {
    maintainer: HashSet.fromIterable<string>(question.maintainer),
    state: HashSet.fromIterable<string>(question.state),
    tag: HashSet.fromIterable<string>(question.tag),
  };

  const fits = (row: FoundFlag, filter: FilterName) =>
    HashSet.isEmpty(picked[filter]) ||
    Arr.some([...valuesOf[filter](row)], (value) =>
      HashSet.has(picked[filter], value)
    );

  const shown = Arr.filter(found, (row) =>
    Arr.every(FilterNameSchema.literals, (filter) => fits(row, filter))
  );

  const sorted = sortRows(shown, sort, places);

  const values: Readonly<Record<FilterName, readonly string[]>> = {
    maintainer: maintainers,
    state: FlagStateSchema.literals,
    tag: tags,
  };

  const optionsOf = (filter: typeof FilterNameSchema.Type) => {
    const others = Arr.filter(
      FilterNameSchema.literals,
      (other) => other !== filter
    );

    const counted = Fn.pipe(
      found,
      Arr.filter((row) => Arr.every(others, (other) => fits(row, other))),
      Arr.flatMap((row) => [...valuesOf[filter](row)]),
      Arr.groupBy(Fn.identity)
    );

    return Arr.map(
      Arr.dedupe([...values[filter], ...question[filter]]),
      (value) => ({
        count: Rec.get(counted, value).pipe(
          Option.match({ onNone: () => 0, onSome: Arr.length })
        ),
        isPicked: HashSet.has(picked[filter], value),
        value,
      })
    );
  };

  const byState = Arr.groupBy(sorted, ({ serving }) => serving.state);

  const groups: readonly {
    readonly rows: readonly FoundFlag[];
    readonly state: Option.Option<FlagState>;
  }[] = isGrouped
    ? Arr.flatMap(FlagStateSchema.literals, (state) =>
        byState[state] === undefined
          ? []
          : [{ rows: byState[state], state: Option.some(state) }]
      )
    : [{ rows: sorted, state: Option.none() }];

  return {
    beyond: isSearch(query) ? found.length - shown.length : 0,
    count: shown.length,
    rows: Arr.flatMap(groups, ({ rows }) => rows),
    groups,
    isGrouped,
    optionsOf,
    sort,
  };
};
