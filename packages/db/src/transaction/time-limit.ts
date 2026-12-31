import type * as PgClient from "@effect/sql-pg/PgClient";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";

const joinInTime = <A, E>(fiber: Fiber.Fiber<A, E>) =>
  Fiber.join(fiber).pipe(
    Effect.timeoutOrElse({
      duration: "1 minute",
      orElse: () =>
        Effect.die(
          new Cause.TimeoutError("Postgres did not finish within one minute")
        ),
    })
  );

const stop = <A, E>(fiber: Fiber.Fiber<A, E>, exit: Exit.Exit<A, E>) =>
  Exit.hasInterrupts(exit)
    ? Fiber.interrupt(fiber).pipe(Effect.timeoutOption("10 seconds"))
    : Effect.sync(() => {
        fiber.interruptUnsafe();
      });

/** Stops waiting for Postgres after one minute. If the network drops a connection without a word, the operating system only notices after about 16 minutes. The work runs in its own fiber, because nothing can interrupt a `COMMIT`. If the caller stops earlier, it waits up to 10 seconds for the rollback. In a transaction of the host, the host decides how long to wait. */
export const withTimeLimit =
  ({ transactionService }: PgClient.PgClient) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    Effect.serviceOption(transactionService).pipe(
      Effect.flatMap((outer) =>
        Option.isSome(outer)
          ? work
          : Effect.acquireUseRelease(Effect.forkDetach(work), joinInTime, stop)
      )
    );

/** Limits the queries of Drizzle. */
export const withLimitedQueries = (client: PgClient.PgClient) => {
  const limited = withTimeLimit(client);

  const unsafe = (...query: Parameters<PgClient.PgClient["unsafe"]>) => {
    const { raw, values, withoutTransform } = client.unsafe(...query);

    return {
      raw: limited(raw),
      values: limited(values),
      withoutTransform: limited(withoutTransform),
    };
  };

  const limitedClient = { ...client, unsafe };

  // SAFETY: Drizzle never calls the client itself, and only runs a query with `raw`, `values`, or `withoutTransform`. Only its own `transaction` does more, and `Queries` does not have it.
  return Fn.cast<typeof limitedClient, PgClient.PgClient>(limitedClient);
};
