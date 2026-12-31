import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Str from "effect/String";
import * as Struct from "effect/Struct";

import { reasonsOf } from "#contracts/flag/rank.ts";
import { isOnAndOff } from "#contracts/flag/variants.ts";
import { environmentIdsOf } from "#contracts/list/known.ts";
import { phraseOf } from "#contracts/list/phrase.ts";
import { isMatch, isSearch } from "#contracts/list/search.ts";

import type {
  FilterOptionsSchema,
  FlagPageSchema,
  ListedFlagSchema,
} from "./answer.ts";
import { arrangeFlags, nameIn } from "./arrange.ts";
import type { FoundFlag, KnownFlags } from "./arrange.ts";
import type { FlagQuestion } from "./question.ts";

type Options = ReturnType<ReturnType<typeof arrangeFlags>["optionsOf"]>;

const firstOptions = 20;
const mostOptions = 100;

/** Shows a flag that `arrangeFlags` found in a list. */
export const listed = (
  known: KnownFlags,
  { language, query }: Pick<FlagQuestion, "language" | "query">
) => {
  const nameOf = nameIn(known, language);
  const reasonsFor = reasonsOf(query);

  return (row: FoundFlag) => {
    const { flag, maintainer, serving } = row;
    const hasPlainValues = isOnAndOff(flag);

    return {
      ...Struct.pick(flag, ["id", "key", "name", "tags"]),
      changedAt: serving.changedAt,
      changedBy: Option.map(serving.changedBy, nameOf),
      maintainer,
      reasons: reasonsFor(row),
      serving: Struct.pick(serving, [
        "dividedBy",
        "hasTargets",
        "rules",
        "shares",
        "state",
      ]),
      variants: Arr.map(flag.variants, ({ value, ...variant }) => ({
        ...variant,
        value: hasPlainValues && Predicate.isBoolean(value) ? value : "other",
      })),
    } satisfies typeof ListedFlagSchema.Type;
  };
};

const labelled = (options: Options, labelOf: (value: string) => string) =>
  Arr.map(options, ({ count, value }) => ({
    count,
    value,
    label: labelOf(value),
  }));

const maintainerLabel = (
  known: KnownFlags,
  language: FlagQuestion["language"]
) => {
  const nameOf = nameIn(known, language);

  return (id: string) => (id === "" ? "" : nameOf(id));
};

const isNobody = ({ value }: { readonly value: string }) => value === "";

const firstOf = (options: Options) =>
  Arr.filter(
    options,
    (option, index) =>
      index < firstOptions || option.isPicked || isNobody(option)
  );

/** The first `rows` of the list that answers a question, and what stands around them. */
export const pageOf = (
  known: KnownFlags,
  { rows, ...question }: FlagQuestion & { readonly rows: number }
) => {
  const list = arrangeFlags(known, question);
  const maintainers = list.optionsOf("maintainer");
  const tags = list.optionsOf("tag");
  const states = list.optionsOf("state");

  const countOf = (state: (typeof question.state)[number]) =>
    Arr.findFirst(states, ({ value }) => value === state).pipe(
      Option.match({ onNone: () => 0, onSome: ({ count }) => count })
    );

  return {
    ...Struct.pick(list, ["beyond", "count", "isGrouped", "sort"]),
    best: isSearch(question.query)
      ? Option.map(Arr.head(list.rows), ({ flag }) => flag.key)
      : Option.none(),
    environmentIds: environmentIdsOf(known.items),
    groups: Arr.map(list.groups, (group) => ({
      count: group.rows.length,
      state: group.state,
    })),
    maintainers: {
      options: labelled(
        firstOf(maintainers),
        maintainerLabel(known, question.language)
      ),
      total: maintainers.length,
    },
    rows: Arr.map(Arr.take(list.rows, rows), listed(known, question)),
    states: {
      new: countOf("new"),
      off: countOf("off"),
      on: countOf("on"),
      partial: countOf("partial"),
    },
    tags: {
      options: labelled(firstOf(tags), (tag) => tag),
      total: tags.length,
    },
    total: known.items.length,
  } satisfies Omit<typeof FlagPageSchema.Type, "_tag" | "digest" | "version">;
};

const nearestTo = (
  options: (typeof FilterOptionsSchema.Type)["options"],
  text: string
) => {
  const wanted = phraseOf(text);

  const { begun, exact, others } = Arr.groupBy(options, ({ label }) => {
    const words = phraseOf(label);

    if (words === wanted) {
      return "exact";
    }

    return Str.startsWith(wanted)(words) ? "begun" : "others";
  });

  return { exact: exact ?? [], others: [...(begun ?? []), ...(others ?? [])] };
};

/**
 * The values of a filter whose label fits the `text`: all whose label is the text, then the first 100
 * others. Labels that start with the text come before the rest. The value for flags that nobody looks
 * after always comes with them, because only the reader knows what it is called.
 */
export const filterOptions = (
  known: KnownFlags,
  {
    filter,
    text,
    ...question
  }: FlagQuestion & {
    readonly filter: "maintainer" | "tag";
    readonly text: string;
  }
) => {
  const fits = isMatch(text);

  const fitting = Arr.filter(
    labelled(
      arrangeFlags(known, question).optionsOf(filter),
      filter === "tag"
        ? (tag) => tag
        : maintainerLabel(known, question.language)
    ),
    (option) => isNobody(option) || fits(option.label)
  );

  const { exact, others } = isSearch(text)
    ? nearestTo(fitting, text)
    : { exact: [], others: fitting };

  return {
    options: [
      ...exact,
      ...Arr.filter(
        others,
        (option, index) => index < mostOptions || isNobody(option)
      ),
    ],
    total: fitting.length,
  } satisfies typeof FilterOptionsSchema.Type;
};
