import type * as SqliteClient from "@effect/sql-sqlite-do/SqliteClient";

export interface DurableObjectState {
  readonly blockConcurrencyWhile: (start: () => Promise<void>) => Promise<void>;
  readonly storage: NonNullable<SqliteClient.SqliteClientConfig["storage"]>;
}

export interface DurableObjects {
  readonly getByName: (name: string) => {
    readonly fetch: (request: Request) => Promise<Response>;
  };
}

/** What the platform passes to the Worker. The value of a setting that is not set is `null`. */
export type Bindings = Readonly<Record<string, DurableObjects | string | null>>;
