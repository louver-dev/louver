/** The database for the flags. Provide it with a layer from `louver/postgres` or `louver/sqlite/*`. */
export interface LouverDatabase {
  readonly name: "@louver/db/database";
}
