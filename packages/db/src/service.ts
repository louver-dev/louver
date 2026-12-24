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
  db,
  tables,
}: Pick<(typeof Database)["Service"], "addTables"> & {
  readonly client: Pick<
    SqlClient.SqlClient,
    "afterCommit" | "transactionService" | "withTransaction"
  >;
  readonly db: Queries;
  readonly tables: Tables;
}) => {
  const run = <A, E, R>(
    body: Effect.Effect<A, E, R>,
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
          client.withTransaction,
          Effect.catchIf(SqlError.isSqlError, Effect.die, Effect.fail)
        );
      })
    );

  return Database.of({
    addTables,
    tables,
    $count: db.$count.bind(db),
    afterCommit: client.afterCommit,
    delete: db.delete.bind(db),
    expectUnique: (write) =>
      run(write).pipe(
        Effect.catchIf(
          isUniqueViolation,
          () => Effect.fail(new UniqueViolation()),
          Effect.die
        )
      ),
    insert: db.insert.bind(db),
    select: db.select.bind(db),
    transaction: <A, E, R>(
      body: Effect.Effect<A, E | EffectDrizzleQueryError, R>,
      options?: { readonly timeLimit?: Duration.Input }
    ) =>
      run(body, options?.timeLimit).pipe(
        Effect.catchIf(isQueryError, Effect.die, Effect.fail)
      ),
    update: db.update.bind(db),
  });
};
