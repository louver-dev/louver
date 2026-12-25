import { EntityKeySchema } from "@louver/contracts/key";
import { isStorable } from "@louver/contracts/text";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { isSearch } from "./search.ts";
import { FlagStateSchema } from "./serving.ts";

const TextSchema = Schema.String.check(isStorable);

const severalOf = <S extends Schema.Constraint>(item: S) =>
  Schema.Array(item).pipe(Schema.withDecodingDefaultKey(Effect.succeed([])));

const SortColumnSchema = Schema.Literals([
  "auto",
  "changed",
  "maintainer",
  "name",
  "share",
  "tag",
]);

export type SortColumn = typeof SortColumnSchema.Type;

const SortSchema = Schema.TemplateLiteralParser([
  Schema.Literals(["", "-"]),
  SortColumnSchema,
]);

/**
 * What the address of the flag list says about it. An empty `maintainer` stands for flags that
 * nobody looks after, and `sort=-name` sorts the names from Z to A.
 */
export const ListSearchSchema = Schema.Struct({
  env: Schema.optionalKey(EntityKeySchema),
  group: Schema.Literals(["auto", "state"]).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("auto" as const))
  ),
  maintainer: severalOf(TextSchema),
  query: TextSchema.pipe(Schema.withDecodingDefaultKey(Effect.succeed(""))),
  sort: SortSchema.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("auto" as const))
  ),
  state: severalOf(FlagStateSchema),
  tag: severalOf(TextSchema),
});

export type ListSearch = typeof ListSearchSchema.Type;

const newestFirst: ListSearch["sort"] = ["-", "changed"];

const isAutomatic = ({ group, sort: [, column] }: ListSearch) =>
  group === "auto" && column === "auto";

/**
 * How the list is arranged. It starts in groups, the last change first. A search puts the best hit
 * first, and then the column is `auto`. A person who sorts or groups overrules both.
 */
export const arrangementOf = (search: ListSearch) => {
  const { group, query, sort } = search;
  const [, column] = sort;

  return isAutomatic(search) && isSearch(query)
    ? { isGrouped: false, sort }
    : {
        isGrouped: group === "state" || column === "auto",
        sort: column === "auto" ? newestFirst : sort,
      };
};

/** What a press on the head of a column changes: the first press sorts, the next one turns it around. */
export const sortedBy = (search: ListSearch, column: SortColumn) => {
  const [direction, current] = arrangementOf(search).sort;
  const isDescendingFirst = column === "changed" || column === "share";

  const isDescending =
    current === column ? direction === "" : isDescendingFirst;

  const sort: ListSearch["sort"] = [isDescending ? "-" : "", column];

  return { sort };
};

/** Turns the groups on or off, and keeps the order of the flags. */
export const regrouped = (search: ListSearch) => {
  const { isGrouped, sort } = arrangementOf(search);

  return {
    group: isGrouped ? ("auto" as const) : ("state" as const),
    sort: sort[1] === "auto" ? newestFirst : sort,
  };
};
