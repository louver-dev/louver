import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Order from "effect/Order";
import * as Predicate from "effect/Predicate";
import * as Struct from "effect/Struct";

import type { KnownFlags } from "#contracts/flag/list/arrange.ts";
import { arrangementOf } from "#contracts/flag/list/question.ts";
import type { FlagQuestion } from "#contracts/flag/list/question.ts";
import { rankOf } from "#contracts/flag/rank.ts";
import { FlagStateSchema, servingIn } from "#contracts/flag/serving.ts";
import { isSearch } from "#contracts/list/search.ts";
import { unknownPerson } from "#contracts/user/unknown-person.ts";

type Filters = Readonly<
  Record<"maintainer" | "state" | "tag", readonly string[]>
>;

const orderIn = (language: string) => {
  const { compare } = new Intl.Collator(language, {
    numeric: true,
    sensitivity: "base",
  });

  return Order.make<string>((one, other) => Num.sign(compare(one, other)));
};

const isOneOf = (wanted: readonly string[], values: readonly string[]) =>
  wanted.length === 0 || Arr.some(values, (value) => wanted.includes(value));

const findRows = (
  { items, names }: KnownFlags,
  { environmentId, language, query }: FlagQuestion
) =>
  Arr.flatMap(items, (flag) => {
    const { maintainerId, tags } = flag;

    const maintainer =
      maintainerId === null
        ? ""
        : (names.get(maintainerId) ?? unknownPerson[language]);

    const rank = rankOf(query)({ flag, maintainer });
    const serving = servingIn(flag, environmentId);

    const values: Filters = {
      maintainer: [maintainerId ?? ""],
      state: [serving.state],
      tag: tags,
    };

    return rank.pipe(
      Option.map((place) => ({ flag, maintainer, place, serving, values })),
      Option.toArray
    );
  });

type Row = ReturnType<typeof findRows>[number];

const cellsOf = ({ flag, maintainer, place, serving }: Row) => {
  const reached = Arr.filter(serving.shares, ({ tone }) => tone !== "stone");

  return {
    auto: place,
    changed: serving.changedAt.getTime(),
    maintainer: maintainer === "" ? undefined : maintainer,
    name: flag.name,
    share:
      serving.state === "new"
        ? undefined
        : Arr.reduce(reached, 0, (sum, { share }) => sum + share),
    tag: flag.tags[0],
  };
};

const orderOf = (
  [direction, column]: FlagQuestion["sort"],
  names: Order.Order<string>
) => {
  const isReversed = direction === "-" && column !== "auto";

  const byCell = Order.make<Row>((one, other) => {
    const left = cellsOf(one)[column];
    const right = cellsOf(other)[column];

    if (left === undefined || right === undefined) {
      return Order.Boolean(left === undefined, right === undefined);
    }

    const order =
      Predicate.isNumber(left) && Predicate.isNumber(right)
        ? Order.Number(left, right)
        : names(String(left), String(right));

    return isReversed ? Num.sign(-order) : order;
  });

  return Order.combineAll([
    byCell,
    Order.mapInput(names, ({ flag }: Row) => flag.name),
    Order.mapInput(Order.String, ({ flag }: Row) => flag.key),
  ]);
};

/** Lists all flags that answer a question in the plainest way, to compare a fast list with it. */
export const plainList = (known: KnownFlags, question: FlagQuestion) => {
  const names = orderIn(question.language);
  const { isGrouped, sort } = arrangementOf(question);
  const found = findRows(known, question);

  const fitting = (filters: Filters) =>
    Arr.filter(
      found,
      ({ values }) =>
        isOneOf(filters.maintainer, values.maintainer) &&
        isOneOf(filters.state, values.state) &&
        isOneOf(filters.tag, values.tag)
    );

  const shown = Arr.sort(fitting(question), orderOf(sort, names));

  const keysIn = (state: string) =>
    Fn.pipe(
      shown,
      Arr.filter(({ serving }) => serving.state === state),
      Arr.map(({ flag }) => flag.key)
    );

  const groups = isGrouped
    ? Arr.filter(
        Arr.map(FlagStateSchema.literals, (state) => ({
          keys: keysIn(state),
          state: Option.some(state),
        })),
        ({ keys }) => keys.length > 0
      )
    : [{ keys: Arr.map(shown, ({ flag }) => flag.key), state: Option.none() }];

  const everyFlag = findRows(known, { ...question, query: "" });

  const maintainers = Fn.pipe(
    everyFlag,
    Arr.sortBy(
      Order.mapInput(Order.Boolean, ({ maintainer }: Row) => maintainer === ""),
      Order.mapInput(names, ({ maintainer }: Row) => maintainer)
    ),
    Arr.map(({ flag }) => flag.maintainerId ?? "")
  );

  const tags = Arr.sort(
    Arr.flatMap(known.items, (flag) => flag.tags),
    names
  );

  const optionsOf = (filter: keyof Filters, values: readonly string[]) => {
    const all: readonly string[] = [...values, ...question[filter]];

    return Arr.map(Arr.dedupe(all), (value) => ({
      count: fitting({ ...question, [filter]: [value] }).length,
      value,
    }));
  };

  return {
    beyond: isSearch(question.query) ? found.length - shown.length : 0,
    groups: Arr.map(groups, ({ keys, state }) => ({
      count: keys.length,
      state,
    })),
    keys: Arr.flatMap(groups, Struct.get("keys")),
    maintainers: optionsOf("maintainer", maintainers),
    states: optionsOf("state", FlagStateSchema.literals),
    tags: optionsOf("tag", tags),
    isGrouped,
    sort,
  };
};
