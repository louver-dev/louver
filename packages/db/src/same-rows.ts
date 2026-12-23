import type { InferInsertModel, InferSelectModel, Table } from "drizzle-orm";

export type Rows<Tables> = {
  [Name in keyof Tables]: Tables[Name] extends Table
    ? {
        readonly insert: InferInsertModel<Tables[Name]>;
        readonly select: InferSelectModel<Tables[Name]>;
      }
    : never;
};

/** Resolves to the Postgres tables if their rows have the same types as the SQLite tables. */
export type SameRows<Postgres, Sqlite> = [
  Rows<Postgres>,
  Rows<Sqlite>,
] extends [Rows<Sqlite>, Rows<Postgres>]
  ? Postgres
  : "rows differ between SQLite and Postgres";
