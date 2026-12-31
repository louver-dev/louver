import { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import type * as SqlClient from "effect/sql/SqlClient";
import * as SqlError from "effect/sql/SqlError";

import type { Queries, Tables } from "./database.ts";
import { Database } from "./database.ts";
import { UniqueViolation, isUniqueViolation } from "./unique-violation.ts";

const isQueryError: Predicate.Refinement<unknown, EffectDrizzleQueryError> =
  Schema.is(EffectDrizzleQueryError);

export const databaseOf = ({
  addTables,
  client,
  db: queries,
  tables,
}: Pick<(typeof Database)["Service"], "addTables"> & {
  readonly client: Pick<
    SqlClient.SqlClient,
    "afterCommit" | "transactionService" | "withTransaction"
  > & { readonly withSnapshot: SqlClient.SqlClient["withTransaction"] };
  readonly db: Queries;
  readonly tables: Tables;
}) => {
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
    snapshot: runQueries(client.withSnapshot),
    transaction: runQueries(client.withTransaction),
    update: queries.update.bind(queries),
  });
};
