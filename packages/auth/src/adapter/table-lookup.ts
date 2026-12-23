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
} from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import { Array as Arr, Effect, Record as Rec, Schema } from "effect";

class UnsupportedQuery extends Schema.TaggedError<
  UnsupportedQuery,
  { readonly brand: unique symbol }
>()("UnsupportedQuery", { asked: Schema.String }) {}

export const findNamed = <A>(
  items: Readonly<Record<string, A>>,
  name: string
) =>
  Effect.fromOption(
    Rec.get(items, name),
    () => new UnsupportedQuery({ asked: name })
  );

type Condition = (column: SQLiteColumn, value: CleanedWhere["value"]) => SQL;

const conditions = {
  gt,
  gte,
  lt,
  lte,
  eq: (column, value) => (value === null ? isNull(column) : eq(column, value)),
  in: (column, value) => inArray(column, Arr.ensure(value)),
  ne: (column, value) =>
    value === null ? isNotNull(column) : ne(column, value),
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
      where.filter((clause) => clause.connector === connector),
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

export const rowFor = Effect.fnUntraced(function* (
  table: SQLiteTable,
  data: Parameters<CustomAdapter["updateMany"]>[0]["update"]
) {
  yield* Effect.forEach(
    Object.keys(data),
    (field) => findNamed(getColumns(table), field),
    { concurrency: 1, discard: true }
  );

  return yield* decodeRow(data);
});
