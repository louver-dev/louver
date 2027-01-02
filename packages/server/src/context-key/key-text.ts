import type { SQL } from "drizzle-orm";
import { sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Order from "effect/Order";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";

const encodeText = Schema.encodeResult(Schema.fromJsonString(Schema.String));

const otherCharacters = /[^\u{20}-\u{7E}]+/u;

/** How a text looks in a JSON column, without the quotes around it. */
export const inJson = (text: string) =>
  Fn.pipe(text, encodeText, Result.getOrThrow, Str.slice(1, -1));

/** Finds the rows that can have a text in a column, also in another spelling or inside a longer word. Look into each row before you use it: SQLite knows other spellings only for `a` to `z`, so this compares the longest part of the text without other characters. */
export const mayHave = (place: SQL | AnySQLiteColumn, text: string) => {
  const part = Arr.max(
    Str.split(text, otherCharacters),
    Order.mapInput(Order.Number, Str.length)
  );

  return sql`instr(lower(${place}), lower(${part})) > 0`;
};

/** All texts, numbers and property names in the values of a JSON column. It leaves out the names that Louver gives, such as `id` in a list of variants. */
export const textsInJson = (column: AnySQLiteColumn) =>
  sql`(select group_concat(case when type in ('text', 'integer', 'real') then atom else '' end || char(31) || case when path like '%.%' and typeof(key) = 'text' then key else '' end, char(31)) from json_tree(${column}))`;

/** Checks if a text has a key as a whole word, so `4711` is not in `14711`. */
export const hasWord = (text: string, word: string) =>
  new RegExp(
    String.raw`(?<![\p{L}\p{N}])${RegExp.escape(word)}(?![\p{L}\p{N}])`,
    "iu"
  ).test(text);
