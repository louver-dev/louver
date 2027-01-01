import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import type * as Scope from "effect/Scope";

import { DatabaseFailed } from "#effect/errors.ts";

const longestAnswer = "30 seconds";

/**
 * Runs an effect in a fiber of the layer. If nobody waits for it any more, it is interrupted in the background, because its own cleanup can take long too.
 *
 * @param scope - The scope of the layer. When it closes, the effect ends too.
 * @param goesOn - Tells if the effect of a fiber has to go on, also if nobody waits for it any more.
 * @returns A function that changes an effect in this way.
 */
export const inLayer =
  (
    scope: Scope.Scope,
    goesOn?: (fiber: Fiber.Fiber<unknown, unknown>) => boolean
  ) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.acquireUseRelease(
      Effect.forkIn(effect, scope, { startImmediately: true }),
      Fiber.join,
      (fiber) =>
        Effect.sync(() => {
          if (goesOn?.(fiber) !== true) {
            fiber.interruptUnsafe();
          }
        })
    );

/**
 * Runs an effect that the app wrote for its database in a fiber of the layer, but waits at most 30 seconds for it. Give the effect a scope of its own, so that a connection that it takes goes back right after it.
 *
 * @param scope - The scope of the layer. When it closes, the effect ends too.
 * @param name - The name of the function that the app wrote.
 * @param meaning - What a missing answer means.
 * @returns A function that changes an effect of the app in this way.
 */
export const askDatabase =
  (scope: Scope.Scope, name: "load" | "save", meaning = "") =>
  <A, E, R>(question: Effect.Effect<A, E, R>) =>
    question.pipe(
      Effect.mapError(
        (cause) => new DatabaseFailed({ cause, message: `\`${name}\` failed` })
      ),
      inLayer(scope),
      Effect.timeoutOrElse({
        duration: longestAnswer,
        orElse: () => {
          const message = `\`${name}\` did not answer for ${longestAnswer}${meaning}`;

          return Effect.fail(
            new DatabaseFailed({
              cause: new Cause.TimeoutError(message),
              message,
            })
          );
        },
      })
    );
