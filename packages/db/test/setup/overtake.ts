import { Database } from "@louver/db/database";
import { is } from "drizzle-orm";
import { SQLiteInsertBase } from "drizzle-orm/sqlite-core/query-builders/insert";
import * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Str from "effect/String";

interface Stop {
  readonly before: string;
  readonly goOn: Deferred.Deferred<undefined>;
  readonly reached: Deferred.Deferred<{ readonly isInTransaction: boolean }>;
}

const IsInTransaction = Context.Reference<boolean>(
  "@louver/db/test/setup/overtake/IsInTransaction",
  { defaultValue: () => false }
);

class NextStop extends Context.Service<
  NextStop,
  Ref.Ref<Option.Option<Stop>>
>()("@louver/db/test/setup/overtake/NextStop") {
  static readonly layer = Option.none<Stop>().pipe(
    Ref.make,
    Layer.effect(this)
  );
}

const waitBefore = (stop: Ref.Ref<Option.Option<Stop>>, write: string) =>
  Effect.gen(function* () {
    const isInTransaction = yield* IsInTransaction;
    const next = yield* Ref.get(stop);

    if (Option.isNone(next) || !Str.startsWith(next.value.before)(write)) {
      return;
    }

    yield* Ref.set(stop, Option.none());

    yield* Deferred.succeed(next.value.reached, { isInTransaction });

    yield* Deferred.await(next.value.goOn);
  });

const DatabaseThatStops = Layer.effect(
  Database,
  Effect.gen(function* () {
    const db = yield* Database;
    const stop = yield* NextStop;

    return Database.of({
      ...db,
      expectUnique: (write) =>
        waitBefore(
          stop,
          is(write, SQLiteInsertBase) ? write.toSQL().sql : ""
        ).pipe(Effect.andThen(db.expectUnique(write))),
      snapshot: (queries) =>
        db.snapshot(Effect.provideService(queries, IsInTransaction, true)),
      transaction: (body, options) =>
        waitBefore(stop, "transaction").pipe(
          Effect.andThen(
            db.transaction(
              Effect.provideService(body, IsInTransaction, true),
              options
            )
          )
        ),
    });
  })
);

/** What `overtake` needs below the services of a test. */
export const Overtaking = DatabaseThatStops.pipe(
  Layer.provideMerge(NextStop.layer)
);

/**
 * Stops `first` right before it writes, runs `second` from its start to its end, and then lets `first`
 * go on. So `first` writes with what it read before `second` changed it. `before` is `"transaction"`,
 * or the start of an `INSERT` that can hit a unique row. If that `INSERT` is a part of a transaction,
 * `second` has to wait for the end of it, so it only starts before `first` goes on.
 *
 * Nothing else may write meanwhile: the stop takes the first write that fits, no matter whose it is.
 * So the test must check the outcomes of both requests.
 */
export const overtake = Effect.fnUntraced(function* <A, B, E, F, R, S>({
  before,
  first,
  second,
}: {
  readonly before: string;
  readonly first: Effect.Effect<A, E, R>;
  readonly second: Effect.Effect<B, F, S>;
}) {
  const nextStop = yield* NextStop;
  const goOn = yield* Deferred.make<undefined>();
  const reached = yield* Deferred.make<{ readonly isInTransaction: boolean }>();

  yield* Ref.set(nextStop, Option.some({ before, goOn, reached }));

  const running = yield* Effect.forkChild(first);

  const neverReached = Fiber.join(running).pipe(
    Effect.ensuring(Ref.set(nextStop, Option.none())),
    Effect.andThen(Effect.die(`The first request has no ${before}`))
  );

  const { isInTransaction } = yield* reached.pipe(
    Deferred.await,
    Effect.raceFirst(neverReached)
  );

  const overtaking = yield* Effect.forkChild(second, {
    startImmediately: true,
  });

  if (!isInTransaction) {
    yield* Fiber.join(overtaking);
  }

  yield* Deferred.succeed(goOn, undefined);

  return [yield* Fiber.join(running), yield* Fiber.join(overtaking)] as const;
});
