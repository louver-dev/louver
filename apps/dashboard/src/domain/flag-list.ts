import { rankOf } from "@louver/contracts/flag/rank";
import type { Searchable } from "@louver/contracts/flag/rank";
import { isSearch } from "@louver/contracts/flag/search";
import { FlagStateSchema, servingIn } from "@louver/contracts/flag/serving";
import type { Serving } from "@louver/contracts/flag/serving";
import type { EnvironmentId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

import { FilterNameSchema } from "./filters.ts";
import type { FilterName } from "./filters.ts";
import { arrangementOf } from "./list-search.ts";
import type { ListSearch } from "./list-search.ts";
import type { Flags } from "./live-flags.ts";

/** A flag of the list with what it serves in the environment. */
export interface ListedFlag extends Searchable {
  readonly rank: number;
  readonly serving: Serving;
}

const valuesOf = {
  maintainer: ({ flag }: ListedFlag) => [flag.maintainerId ?? ""],
  state: ({ serving }: ListedFlag) => [serving.state],
  tag: ({ flag }: ListedFlag) => flag.tags,
} satisfies Record<FilterName, (row: ListedFlag) => readonly string[]>;

const readValues = (row: ListedFlag, filter: FilterName) => {
  const values: readonly string[] = valuesOf[filter](row);

  return values;
};

const fits = (row: ListedFlag, search: ListSearch, filter: FilterName) => {
  const picked: readonly string[] = search[filter];

  return (
    Arr.isReadonlyArrayEmpty(picked) ||
    Arr.some(readValues(row, filter), (value) => Arr.contains(picked, value))
  );
};

const reached = ({ serving: { shares, state } }: ListedFlag) =>
  state === "new"
    ? Option.none()
    : Option.some(
        Num.sumAll(
          Arr.map(shares, ({ share, tone }) => (tone === "stone" ? 0 : share))
        )
      );

/** Sorts names as people of a language expect it. */
export const nameOrder = (language: string) => {
  const collator = new Intl.Collator(language, {
    numeric: true,
    sensitivity: "base",
  });

  return Order.make<string>((one, other) =>
    Num.sign(collator.compare(one, other))
  );
};

const missingLast = <A>(order: Order.Order<A>) =>
  Order.make<Option.Option<A>>((one, other) =>
    Option.match(Option.all([one, other]), {
      onNone: () => Order.Boolean(Option.isNone(one), Option.isNone(other)),
      onSome: ([first, second]) => order(first, second),
    })
  );

const maintainerOf = ({ flag, maintainer }: Searchable) =>
  Option.as(Option.fromNullOr(flag.maintainerId), maintainer);

const orderOf = (
  [direction, column]: ListSearch["sort"],
  text: Order.Order<string>
) => {
  const byName = Order.mapInput(text, ({ flag }: ListedFlag) => flag.name);

  const directed = <A>(order: Order.Order<A>) =>
    direction === "-" ? Order.flip(order) : order;

  const columns = {
    auto: Order.mapInput(Order.Number, ({ rank }: ListedFlag) => rank),
    changed: directed(
      Order.mapInput(Order.Date, ({ serving }: ListedFlag) => serving.changedAt)
    ),
    maintainer: Order.mapInput(missingLast(directed(text)), maintainerOf),
    name: directed(byName),
    share: Order.mapInput(missingLast(directed(Order.Number)), reached),
    tag: Order.mapInput(missingLast(directed(text)), ({ flag }: ListedFlag) =>
      Arr.head(flag.tags)
    ),
  };

  return Order.combineAll([
    columns[column],
    byName,
    Order.mapInput(Order.String, ({ flag }: ListedFlag) => flag.key),
  ]);
};

const optionsOf = (
  filter: FilterName,
  options: {
    readonly rows: readonly ListedFlag[];
    readonly search: ListSearch;
    readonly values: readonly string[];
  }
) => {
  const { rows, search, values } = options;
  const picked: readonly string[] = search[filter];

  const found = Fn.pipe(
    rows,
    Arr.filter((row) =>
      Arr.every(
        FilterNameSchema.literals,
        (other) => other === filter || fits(row, search, other)
      )
    ),
    Arr.flatMap((row) => readValues(row, filter)),
    Arr.groupBy(Fn.identity)
  );

  return Arr.map(Arr.union(values, picked), (value) => ({
    count: found[value]?.length ?? 0,
    isPicked: Arr.contains(picked, value),
    value,
  }));
};

/**
 * What the flag list shows for its address: the flags that fit the search and the filters, in
 * order and in groups, and the options of each filter with their counts.
 *
 * `best` is the key of the first flag that a search finds.
 *
 * Inside a filter one value is enough, and all filters have to fit. `beyond` counts the flags that
 * only the search finds. A list without groups has one group without a state.
 */
export const listFlags = (options: {
  readonly environmentId: EnvironmentId;
  readonly flags: Flags;
  /** The language that decides how names are sorted. */
  readonly language: string;
  readonly nameOf: (maintainer: Flags[number]["maintainerId"]) => string;
  readonly search: ListSearch;
}) => {
  const { environmentId, flags, language, nameOf, search } = options;
  const names = nameOrder(language);
  const rankIn = rankOf(search.query);

  const rows = Arr.map(flags, (flag) => ({
    flag,
    maintainer: nameOf(flag.maintainerId),
    serving: servingIn(flag, environmentId),
  }));

  const found: readonly ListedFlag[] = Arr.getSomes(
    Arr.map(rows, (row) =>
      Option.map(rankIn(row), (rank) => ({ ...row, rank }))
    )
  );

  const { isGrouped, sort } = arrangementOf(search);

  const shown = Fn.pipe(
    found,
    Arr.filter((row) =>
      Arr.every(FilterNameSchema.literals, (filter) =>
        fits(row, search, filter)
      )
    ),
    Arr.sortBy(orderOf(sort, names))
  );

  const maintainers = Fn.pipe(
    rows,
    Arr.dedupeWith(
      (one, other) => one.flag.maintainerId === other.flag.maintainerId
    ),
    Arr.sortBy(Order.mapInput(missingLast(names), maintainerOf)),
    Arr.map(({ flag }) => flag.maintainerId ?? "")
  );

  const tags = Fn.pipe(
    flags,
    Arr.flatMap((flag) => flag.tags),
    Arr.dedupe,
    Arr.sortBy(names)
  );

  const optionsIn = (filter: FilterName, values: readonly string[]) =>
    optionsOf(filter, { rows: found, search, values });

  const groups = isGrouped
    ? Arr.filter(
        Arr.map(FlagStateSchema.literals, (state) => ({
          rows: Arr.filter(shown, ({ serving }) => serving.state === state),
          state: Option.some(state),
        })),
        (group) => Arr.isArrayNonEmpty(group.rows)
      )
    : [{ rows: shown, state: Option.none() }];

  return {
    best: isSearch(search.query)
      ? Arr.head(groups).pipe(
          Option.flatMap(({ rows: [first] }) => Option.fromUndefinedOr(first)),
          Option.map(({ flag }) => flag.key)
        )
      : Option.none(),
    beyond: isSearch(search.query) ? found.length - shown.length : 0,
    count: shown.length,
    filters: {
      maintainer: optionsIn("maintainer", maintainers),
      state: optionsIn("state", FlagStateSchema.literals),
      tag: optionsIn("tag", tags),
    },
    groups,
    isGrouped,
    sort,
  };
};
