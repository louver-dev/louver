import { isSame } from "@louver/core/is-same";
import { millisecondsIn } from "@louver/core/retry/milliseconds-in";
import { nothingSaved } from "@louver/core/saved";
import { keepNewest } from "@louver/core/saved/newest-flags";
import * as Cause from "effect/Cause";
import * as Clock from "effect/Clock";
import type * as Context from "effect/Context";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { Database } from "#effect/database/database-options.ts";
import { DatabaseFailed } from "#effect/errors.ts";

import { askDatabase } from "./ask-database.ts";
import { describeFailure } from "./describe-failure.ts";
import { readFlags } from "./failures.ts";
import { rulesetsOf } from "./rulesets-of.ts";

const firstWait = "5 seconds";
const waitAfterPause = "1 second";
const longPause = Duration.toMillis("1 minute");
const shortestPause = 1000;

interface Loading {
  readonly done: Deferred.Deferred<boolean>;
  isLate: boolean;
}

const toJson = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

const waitFor = (attempt: Loading, duration: Duration.Input) =>
  Deferred.await(attempt.done).pipe(
    Effect.timeoutOrElse({
      duration,
      orElse: () =>
        Effect.sync(() => {
          attempt.isLate = true;
        }),
    })
  );

/**
 * Keeps the newest flags from the database of an app. All users share a load, and it belongs to the scope of the layer and not to the user who started it.
 *
 * @returns `ready` loads the flags if they are old. It waits for them only if there are none yet, or if nobody asked for a long time. `refresh` loads them in any case, even if another load has just started, and tells if it has the newest flags now. `loadSaved` only returns them. `rulesets` emits the newest rules, and then each new version. While somebody runs it, the flags are loaded again when they are old, but at most once per second. The rest is from `keepNewest`.
 */
export const followDatabase = Effect.fnUntraced(function* <E, R>({
  load,
  refreshSeconds,
}: Pick<Database<E, R>, "load"> & { readonly refreshSeconds: number }) {
  const refreshAfter = yield* Effect.sync(() => millisecondsIn(refreshSeconds));
  const clock = yield* Clock.Clock;
  const scope = yield* Effect.scope;
  const services = yield* Effect.context<R>();
  const now = () => clock.currentTimeMillisUnsafe();
  const newest = keepNewest(now);
  let checkedAt = Number.NEGATIVE_INFINITY;
  let loading = Option.none<Loading>();

  const loadSaved = Effect.gen(function* () {
    const loaded = yield* load.pipe(Effect.scoped, askDatabase(scope, "load"));

    if (loaded === undefined || loaded === null) {
      return nothingSaved;
    }

    if (isSame<unknown>(loaded, newest.saved())) {
      return newest.saved();
    }

    const text = yield* toJson(loaded).pipe(
      Effect.mapError(
        (cause) =>
          new DatabaseFailed({
            cause,
            message: "`load` returned something that is not JSON",
          })
      )
    );

    return yield* readFlags(text);
  }).pipe(Effect.provideContext(services));

  const loadNewest = Effect.suspend(() =>
    loadSaved.pipe(
      Effect.map(newest.startLoad()),
      Effect.repeat({ while: (answer) => answer === "again" }),
      Effect.map((answer) => answer === "newest")
    )
  ).pipe(
    Effect.tapCause((cause) =>
      Cause.hasInterruptsOnly(cause)
        ? Effect.void
        : Effect.logWarning(
            `Louver could not load the flags. They keep their last values: ${describeFailure("load", cause)}`
          )
    ),
    Effect.catchCause(() => Effect.succeed(false))
  );

  const start = () => {
    const attempt: Loading = { done: Deferred.makeUnsafe(), isLate: false };

    loading = Option.some(attempt);

    return loadNewest.pipe(
      Effect.updateContext((_: Context.Context<never>) => services),
      Effect.forkIn(scope),
      Effect.map((fiber) => {
        fiber.addObserver((exit) => {
          checkedAt = now();

          loading = Option.none();

          Deferred.doneUnsafe(
            attempt.done,
            exit.pipe(Exit.getSuccess, Option.contains(true), Effect.succeed)
          );
        });

        return attempt;
      })
    );
  };

  const current = Effect.suspend(() =>
    Option.match(loading, { onNone: start, onSome: Effect.succeed })
  ).pipe(Effect.uninterruptible);

  const ready = Effect.gen(function* () {
    const age = Math.abs(now() - checkedAt);

    if (age >= refreshAfter) {
      const attempt = yield* current;

      if (!attempt.isLate && age >= refreshAfter + longPause) {
        const isFirst = checkedAt === Number.NEGATIVE_INFINITY;

        yield* waitFor(attempt, isFirst ? firstWait : waitAfterPause);
      }
    }
  });

  const keepFresh = Effect.suspend(() => {
    const rest =
      Math.max(refreshAfter, shortestPause) - Math.abs(now() - checkedAt);

    return rest > 0
      ? Effect.sleep(rest)
      : Effect.flatMap(current, ({ done }) => Deferred.await(done));
  });

  return {
    ...newest,
    loadSaved,
    ready,
    rulesets: rulesetsOf({
      ...newest,
      keepFresh,
      ready: Effect.suspend(() =>
        Math.abs(now() - checkedAt) < shortestPause ? Effect.void : ready
      ),
    }),
    refresh: Effect.gen(function* () {
      if (Option.isSome(loading)) {
        yield* Deferred.await(loading.value.done);
      }

      const attempt = yield* current;

      return yield* Deferred.await(attempt.done);
    }),
  };
});

/** What `followDatabase` returns. */
export type Followed = Effect.Success<ReturnType<typeof followDatabase>>;
