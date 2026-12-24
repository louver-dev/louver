import * as PgClient from "@effect/sql-pg/PgClient";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import { inject } from "vite-plus/test";

declare module "vite-plus/test" {
  export interface ProvidedContext {
    postgresAddress: string;
  }
}

const user = "postgres";

const urlOf = (role: string, database: string) =>
  Redacted.make(`postgres://${role}@${inject("postgresAddress")}/${database}`);

const executeIn = (database: string, statement: string) =>
  PgClient.PgClient.pipe(
    Effect.flatMap((sql) => sql.unsafe(statement)),
    Effect.provide(PgClient.layer({ url: urlOf(user, database) }), {
      local: true,
    })
  );

/** A new and empty database on the Postgres server of the test run. */
export class PostgresDatabase extends Context.Service<PostgresDatabase>()(
  "@louver/db/test/setup/postgres-database/PostgresDatabase",
  {
    make: Effect.gen(function* () {
      const { uuidV7 } = yield* SecureRandom.SecureRandom;
      const name = yield* uuidV7();

      yield* executeIn(user, `CREATE DATABASE "${name}"`);

      return {
        name,
        execute: (statement: string) => executeIn(name, statement),
        url: urlOf(user, name),
        urlOf: (role: string) => urlOf(role, name),
      };
    }).pipe(Effect.provide(SecureRandom.layerWebCrypto)),
  }
) {
  static readonly layer = Layer.effect(this, this.make);
}
