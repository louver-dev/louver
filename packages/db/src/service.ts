import { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";

import type { Queries } from "./database.ts";
import { Database } from "./database.ts";
import { tables } from "./tables.ts";
import { UniqueViolation, isUniqueViolation } from "./unique-violation.ts";

const isQueryError: Predicate.Refinement<unknown, EffectDrizzleQueryError> =
  Schema.is(EffectDrizzleQueryError);

const beginReading =
  (client: SqlClient.SqlClient) =>
  <A, E, R>(queries: Effect.Effect<A, E, R>) =>
    queries.pipe(
      client.withTransaction,
      Effect.provideService(SqlClient.BeginTransaction, "BEGIN")
    );

export const databaseOf = ({
  addTables,
  db: queries,
}: Pick<(typeof Database)["Service"], "addTables"> & {
  readonly db: Queries & { readonly $client: SqlClient.SqlClient };
}) => {
  const client = queries.$client;

  const run = <A, E, R>(
    body: Effect.Effect<A, E, R>,
    begin: SqlClient.SqlClient["withTransaction"],
    timeLimit?: Duration.Input
  ) =>
    client.transactionService.pipe(
      Effect.serviceOption,
      Effect.flatMap((outer) => {
        const defaultLimit = Option.isSome(outer)
          ? Duration.infinity
          : "10 seconds";

        return body.pipe(
          Effect.timeoutOrElse({
            duration: timeLimit ?? defaultLimit,
            orElse: () =>
              Effect.die(new Cause.TimeoutError("Transaction timed out")),
          }),
          begin,
          Effect.catchIf(SqlError.isSqlError, Effect.die, Effect.fail)
        );
      })
    );

  const runQueries =
    (begin: SqlClient.SqlClient["withTransaction"]) =>
    <A, E, R>(
      body: Effect.Effect<A, E | EffectDrizzleQueryError, R>,
      options?: { readonly timeLimit?: Duration.Input }
    ) =>
      run(body, begin, options?.timeLimit).pipe(
        Effect.catchIf(isQueryError, Effect.die, Effect.fail)
      );

  return Database.of({
    addTables,
    tables,
    $count: queries.$count.bind(queries),
    afterCommit: client.afterCommit,
    delete: queries.delete.bind(queries),
    expectUnique: (write) =>
      run(write, client.withTransaction).pipe(
        Effect.catchIf(
          isUniqueViolation,
          () => Effect.fail(new UniqueViolation()),
          Effect.die
        )
      ),
    insert: queries.insert.bind(queries),
    select: queries.select.bind(queries),
    snapshot: runQueries(beginReading(client)),
    transaction: runQueries(client.withTransaction),
    update: queries.update.bind(queries),
  });
};
