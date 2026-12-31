import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

/** Runs the body in a transaction that starts with the statement. A transaction that the body starts on another client keeps the statement of the host. */
export const beginWith =
  (sql: Pick<SqlClient.SqlClient, "withTransaction">, statement: string) =>
  <A, E, R>(body: Effect.Effect<A, E, R>) =>
    Effect.flatMap(SqlClient.BeginTransaction, (beginOfHost) =>
      body.pipe(
        Effect.provideService(SqlClient.BeginTransaction, beginOfHost),
        sql.withTransaction,
        Effect.provideService(SqlClient.BeginTransaction, statement)
      )
    );
