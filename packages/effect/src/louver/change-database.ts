import type { GivenPerson, Step } from "@louver/core/change/step";
import { attemptsOf } from "@louver/core/retry/attempts";
import type { SavedFlags } from "@louver/core/saved";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Random from "effect/Random";
import * as Semaphore from "effect/Semaphore";

import type { Database } from "#effect/database/database-options.ts";
import type { RulesWouldBeLost } from "#effect/errors.ts";
import { DatabaseFailed } from "#effect/errors.ts";
import type { ChangeFailure } from "#effect/types/editor.ts";

import { askDatabase, inLayer } from "./ask-database.ts";
import { describeFailure } from "./describe-failure.ts";
import { attempt } from "./failures.ts";
import type { Followed } from "./follow-database.ts";

type ToSave = Readonly<
  Extract<
    ReturnType<ReturnType<typeof attemptsOf>["next"]>,
    { readonly todo: "save" }
  >
>;

interface Saving {
  readonly fiber: Fiber.Fiber<unknown, unknown>;
  isLeft: boolean;
}

/**
 * Changes the flags in the database of an app. If somebody interrupts a change while `save` runs, `save` goes on, because the database may store the change in any case. If it did not, the change ends then. If `save` fails or has no answer, nobody knows whether it stored the change, so the flags are loaded again in the background.
 *
 * @returns `inTurn` runs the work of a person after all work that started before it. `change` makes the change of a person, and repeats it on newer flags while other processes are faster. It returns the flags after the change. Use it only in `inTurn`.
 */
export const changeDatabase = Effect.fnUntraced(function* <E, R>(
  followed: Pick<
    Followed,
    "confirm" | "isBehind" | "loadSaved" | "refresh" | "saved"
  >,
  save: Database<never, never, E, R>["save"]
) {
  const services = yield* Effect.context<R>();
  const scope = yield* Effect.scope;
  const turn = yield* Semaphore.make(1);
  const reload = Effect.forkIn(followed.refresh, scope);

  let saving = Option.none<Saving>();

  const goesOn = (fiber: Saving["fiber"]) => {
    const own = Option.filter(saving, (current) => current.fiber === fiber);

    if (Option.isSome(own)) {
      own.value.isLeft = true;
    }

    return Option.isSome(own);
  };

  const store = Effect.fnUntraced(function* ({
    change,
    confirm,
    next,
  }: ToSave) {
    const isStored = yield* save(next, change).pipe(
      Effect.scoped,
      Effect.onError(() => reload),
      askDatabase(scope, "save", ". Nobody knows whether it stored the change")
    );

    if (!Predicate.isBoolean(isStored)) {
      yield* reload;

      return yield* new DatabaseFailed({
        message:
          "`save` has to return true or false, but it returned something else. The change may be stored already",
      });
    }

    return isStored ? confirm() : undefined;
  }, Effect.provideContext(services));

  const storeInAnyCase = Effect.fnUntraced(function* (plan: ToSave) {
    const fiber = yield* Effect.fiber;
    const current: Saving = { fiber, isLeft: false };

    saving = Option.some(current);

    const stored = yield* store(plan).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          saving = Option.none();
        })
      ),
      Effect.tapCause((cause) =>
        current.isLeft && !Cause.hasInterruptsOnly(cause)
          ? Effect.logWarning(
              `A change of the flags failed after somebody interrupted it. The database may have stored it already: ${describeFailure("save", cause)}`
            )
          : Effect.void
      )
    );

    if (stored === undefined && current.isLeft) {
      return yield* Effect.interrupt;
    }

    return stored;
  });

  const inTurn = <A, Failure>(work: Effect.Effect<A, Failure>) =>
    turn.withPermit(work).pipe(inLayer(scope, goesOn));

  const run = Effect.fnUntraced(function* (
    attempts: Readonly<ReturnType<typeof attemptsOf>>
  ): Effect.fn.Return<SavedFlags, ChangeFailure | RulesWouldBeLost> {
    const at = yield* DateTime.nowAsDate;
    const plan = yield* attempt(() => attempts.next(at));

    if (plan.todo === "stop") {
      return plan.after;
    }

    const stored =
      plan.todo === "save" ? yield* storeInAnyCase(plan) : undefined;

    if (stored !== undefined) {
      if (!stored.isNewest) {
        yield* followed.refresh;
      }

      return stored.after;
    }

    const random = yield* Random.next;

    yield* Effect.sleep(attempts.pause(random));

    const newer = yield* followed.loadSaved;

    yield* attempt(() => {
      attempts.retry(newer);
    }).pipe(
      Effect.catchDefect(
        (cause) =>
          new DatabaseFailed({
            cause,
            message: "`load` returned older flags than before",
          })
      )
    );

    return yield* run(attempts);
  });

  return {
    inTurn,
    change: Effect.fnUntraced(function* (person: GivenPerson, step: Step) {
      const saved = yield* followed.loadSaved;

      return yield* run(attemptsOf(followed, { person, saved, step }));
    }),
  };
});
