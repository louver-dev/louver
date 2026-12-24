/** The database for the flags. Provide it with a layer from `@louver/effect/postgres` or `@louver/effect/sqlite/*`. */
export interface LouverDatabase {
  readonly name: "@louver/db/database";
}
