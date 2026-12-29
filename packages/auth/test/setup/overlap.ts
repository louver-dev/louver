import { assert } from "@effect/vitest";
import { Database } from "@louver/db/database";
import { PostgresDatabase } from "@louver/db/test-postgres";
import { sql } from "drizzle-orm";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

const mostTries = 400;

const waitFor = Effect.fnUntraced(function* (count: number) {
  const { select } = yield* Database;

  const waiting = yield* select({ pid: sql`pid` })
    .from(sql`pg_sleep(0.01), pg_stat_activity`)
    .where(sql`datname = current_database() AND wait_event_type = 'Lock'`)
    .pipe(
      Effect.repeat({
        times: mostTries,
        until: ({ length }) => length >= count,
      })
    );

  assert.isAtLeast(waiting.length, count, "Nothing reached the write");
});

/**
 * Prepares two effects that overlap on Postgres. `first` stops at its first `write`. Then
 * `second` runs until it is done or waits for `first`, and `first` goes on.
 */
export const overlap = Effect.fnUntraced(function* <A, B, E, R>({
  first,
  second,
  write,
}: {
  readonly first: Effect.Effect<A, E, R>;
  readonly second: Effect.Effect<B, E, R>;
  readonly write: `${"AFTER UPDATE" | "BEFORE INSERT"} ON ${string}`;
}) {
  const { select, transaction } = yield* Database;
  const { execute } = yield* PostgresDatabase;
  const stopped = yield* Deferred.make<undefined>();
  const finished = yield* Deferred.make<undefined>();

  yield* execute(
    "CREATE OR REPLACE FUNCTION wait_for_test() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN PERFORM pg_advisory_xact_lock_shared(hashtext(TG_ARGV[0])); RETURN NEW; END'"
  );

  yield* execute(
    `CREATE OR REPLACE TRIGGER wait_for_test ${write} FOR EACH ROW EXECUTE FUNCTION wait_for_test('${write}')`
  );

  yield* select({ lock: sql`lock` })
    .from(sql`pg_advisory_xact_lock(hashtext(${write})) AS lock`)
    .pipe(
      Effect.orDie,
      Effect.andThen(Deferred.succeed(stopped, undefined)),
      Effect.andThen(Deferred.await(finished)),
      transaction,
      Effect.forkChild
    );

  yield* Deferred.await(stopped);

  return {
    first,
    second: Effect.gen(function* () {
      yield* waitFor(1);

      const running = yield* Effect.forkChild(second);

      yield* Effect.raceFirst(Fiber.await(running), waitFor(2));

      yield* Deferred.succeed(finished, undefined);

      return yield* Fiber.join(running);
    }),
  };
});
