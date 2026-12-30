import { filterValuesOf } from "@louver/contracts/flag/list/filter-values";
import {
  SortSchema,
  arrangementOf,
} from "@louver/contracts/flag/list/question";
import type { SortColumnSchema } from "@louver/contracts/flag/list/question";
import { FlagStateSchema } from "@louver/contracts/flag/serving";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

import { TextSchema } from "./search-fields.ts";

const filterOf = <Value extends string>(value: Schema.Codec<Value>) =>
  Schema.Array(value).pipe(
    Schema.decodeTo(
      Schema.Array(value).pipe(Schema.toType).check(Schema.isUnique()),
      SchemaTransformation.transform<readonly Value[], readonly Value[]>({
        decode: filterValuesOf<Value>,
        encode: Fn.identity,
      })
    ),
    Schema.withDecodingDefaultKey(Effect.succeed([]))
  );

export type SortColumn = typeof SortColumnSchema.Type;

/**
 * What the address of the flag list says about it. An empty `maintainer` stands for flags that
 * nobody looks after, and `sort=-name` sorts the names from Z to A. A filter with more values than the
 * server takes has only the first ones.
 */
export const ListSearchSchema = Schema.Struct({
  env: Schema.optionalKey(EntityKeySchema),
  group: Schema.Literals(["auto", "state"]).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("auto" as const))
  ),
  maintainer: filterOf(TextSchema),
  query: TextSchema.pipe(Schema.withDecodingDefaultKey(Effect.succeed(""))),
  sort: SortSchema.pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("auto" as const))
  ),
  state: filterOf(FlagStateSchema),
  tag: filterOf(TextSchema),
});

export type ListSearch = typeof ListSearchSchema.Type;

const newestFirst: ListSearch["sort"] = ["-", "changed"];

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
