import { Cause, Duration, Effect, Option } from "effect";
import type { SqlClient } from "effect/sql/SqlClient";
import { isSqlError } from "effect/sql/SqlError";

import type { Queries, Tables } from "#db/database.ts";
import { Database } from "#db/database.ts";
import { UniqueViolation, isUniqueViolation } from "#db/unique-violation.ts";

export const makeDatabase = ({
  addTables,
  client,
  db,
  tables,
}: Pick<(typeof Database)["Service"], "addTables"> & {
  readonly client: Pick<
    SqlClient,
    "afterCommit" | "transactionService" | "withTransaction"
  >;
  readonly db: Queries;
  readonly tables: Tables;
}) => {
  const transaction: (typeof Database)["Service"]["transaction"] = (
    body,
    { timeLimit } = {}
  ) =>
    Effect.flatMap(Effect.serviceOption(client.transactionService), (outer) => {
      const defaultLimit = Option.isSome(outer)
        ? Duration.infinity
        : Duration.seconds(10);

      return body.pipe(
        Effect.timeoutOrElse({
          duration: timeLimit ?? defaultLimit,
          orElse: () =>
            Effect.die(new Cause.TimeoutError("Transaction timed out")),
        }),
        client.withTransaction,
        Effect.catchIf(isSqlError, Effect.die, Effect.fail)
      );
    });

  return Database.of({
    addTables,
    tables,
    transaction,
    $count: db.$count.bind(db),
    afterCommit: client.afterCommit,
    delete: db.delete.bind(db),
    expectUnique: (write) =>
      transaction(write).pipe(
        Effect.catch((error) =>
          isUniqueViolation(error)
            ? Effect.fail(new UniqueViolation())
            : Effect.die(error)
        )
      ),
    insert: db.insert.bind(db),
    select: db.select.bind(db),
    update: db.update.bind(db),
  });
};
