import { ForbiddenError } from "@louver/core/change/forbidden-error";
import { InvalidChangeError } from "@louver/core/change/invalid-change-error";
import { RulesWouldBeLostError } from "@louver/core/change/rules-would-be-lost-error";
import { NeverSavedError } from "@louver/core/retry/never-saved-error";
import {
  DamagedFlagsError,
  readSaved,
} from "@louver/core/saved/damaged-flags-error";
import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Result from "effect/Result";

import {
  DamagedFlags,
  Forbidden,
  InvalidChange,
  NeverSaved,
  RulesWouldBeLost,
} from "#effect/errors.ts";

/**
 * Runs a function of `@louver/core` that makes a change.
 *
 * @param run - The function.
 * @returns Its result. Its errors are tagged. Any other error, for example from a function of the app, is a defect.
 */
export const attempt = <A>(run: () => A) =>
  Effect.sync(run).pipe(
    Effect.catchDefect((defect) =>
      Match.value(defect).pipe(
        Match.when(Match.instanceOf(ForbiddenError), ({ message, needs }) =>
          Effect.fail(new Forbidden({ message, needs }))
        ),
        Match.when(
          Match.instanceOf(InvalidChangeError),
          ({ message, problems }) =>
            Effect.fail(new InvalidChange({ message, problems }))
        ),
        Match.when(Match.instanceOf(NeverSavedError), ({ message }) =>
          Effect.fail(new NeverSaved({ message }))
        ),
        Match.when(
          Match.instanceOf(RulesWouldBeLostError),
          ({ key, message }) =>
            Effect.fail(new RulesWouldBeLost({ key, message }))
        ),
        Match.orElse((cause) => Effect.die(cause))
      )
    )
  );

/**
 * Runs a function like `attempt`, but at once, so that it reads what the app passed before the app can change it.
 *
 * @param run - The function.
 * @returns Its result. Its errors come when the effect runs.
 */
export const attemptNow = <A>(run: () => A) => {
  const result = Result.try(run);

  return attempt(() => Result.getOrThrow(result));
};

/**
 * Reads what an app saved.
 *
 * @param text - The saved flags as JSON.
 * @returns The flags. It fails with `DamagedFlags` if Louver cannot read them.
 */
export const readFlags = (text: string) =>
  Effect.sync(() => readSaved(text)).pipe(
    Effect.catchDefect((defect) =>
      defect instanceof DamagedFlagsError
        ? Effect.fail(
            new DamagedFlags({
              message: defect.message,
              problems: defect.problems,
            })
          )
        : Effect.die(defect)
    )
  );
