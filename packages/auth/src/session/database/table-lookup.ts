import { isStorable } from "@louver/contracts/text";
import type { CleanedWhere, CustomAdapter } from "better-auth/adapters";
import {
  and,
  eq,
  getColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

class UnsupportedQuery extends Schema.TaggedError<
  UnsupportedQuery,
  { readonly brand: unique symbol }
>()("UnsupportedQuery", { asked: Schema.String }) {}

export const findNamed = <A>(
  items: Readonly<Record<string, A>>,
  name: string
) =>
  Effect.fromOption(
    Record.get(items, name),
    () => new UnsupportedQuery({ asked: name })
  );

const isStorableText = Schema.is(Schema.String.check(isStorable));

type Condition = (column: SQLiteColumn, value: CleanedWhere["value"]) => SQL;

const conditions = {
  gt,
  gte,
  lt,
  lte,
  eq: (column, value) => {
    if (value === null) {
      return isNull(column);
    }

    return Predicate.isString(value) && !isStorableText(value)
      ? sql`1 = 0`
      : eq(column, value);
  },
  in: (column, value) => inArray(column, Arr.ensure(value)),
  ne: (column, value) =>
    value === null
      ? isNotNull(column)
      : sql`(${ne(column, value)} or ${column} is null)`,
} satisfies Record<string, Condition>;

const conditionOf = Effect.fnUntraced(function* (
  table: SQLiteTable,
  { field, mode, operator = "eq", value }: CleanedWhere
) {
  if (mode === "insensitive") {
    return yield* new UnsupportedQuery({ asked: mode });
  }

  const column = yield* findNamed(getColumns(table), field);
  const condition = yield* findNamed<Condition>(conditions, operator);

  return condition(column, value);
});

export const filterBy = Effect.fnUntraced(function* (
  table: SQLiteTable,
  where: readonly CleanedWhere[]
) {
  const joinedBy = (connector: CleanedWhere["connector"]) =>
    Effect.forEach(
      Arr.filter(where, (clause) => clause.connector === connector),
      (clause) => conditionOf(table, clause),
      { concurrency: 1 }
    );

  return and(...(yield* joinedBy("AND")), or(...(yield* joinedBy("OR"))));
});

const decodeRow = Schema.decodeUnknownEffect(
  Schema.Record(
    Schema.String,
    Schema.Union([
      Schema.String,
      Schema.Finite,
      Schema.Boolean,
      Schema.Date,
      Schema.Null,
      Schema.Undefined,
    ])
  )
);

const neverStored = ["ipAddress", "userAgent"] as const;

export const rowFor = Effect.fnUntraced(function* (
  table: SQLiteTable,
  data: Parameters<CustomAdapter["updateMany"]>[0]["update"]
) {
  const stored = Struct.omit(data, neverStored);

  yield* Effect.forEach(
    Record.keys(stored),
    (field) => findNamed(getColumns(table), field),
    { concurrency: 1, discard: true }
  );

  return yield* decodeRow(stored);
});
