/** The database that Louver keeps its flags in. Layers name it by this type, so apps never load the types of Drizzle. */
export interface LouverDatabase {
  readonly name: "@louver/db/database";
}
