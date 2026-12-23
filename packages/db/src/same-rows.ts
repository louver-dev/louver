import type { InferInsertModel, InferSelectModel, Table } from "drizzle-orm";

export type Rows<Tables> = {
  [Name in keyof Tables]: Tables[Name] extends Table
    ? {
        readonly insert: InferInsertModel<Tables[Name]>;
        readonly select: InferSelectModel<Tables[Name]>;
      }
    : never;
};

/** The tables for Postgres, if they hold the same rows as the ones for SQLite. */
export type SameRows<Postgres, Sqlite> = [
  Rows<Postgres>,
  Rows<Sqlite>,
] extends [Rows<Sqlite>, Rows<Postgres>]
  ? Postgres
  : "rows differ between SQLite and Postgres";
