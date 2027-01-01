import { describeError } from "@louver/core/describe-error";
import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";

import type { DamagedFlags, DatabaseFailed } from "#effect/errors.ts";

/**
 * Describes why a function of the app failed, for the log of the app. The text has no message of the app or its database, because it can contain data of users.
 *
 * @param name - The name of the function that the app wrote.
 * @param cause - What went wrong in it.
 * @returns The text.
 */
export const describeFailure = (
  name: "load" | "save",
  cause: Cause.Cause<DamagedFlags | DatabaseFailed>
) => {
  const message = cause.pipe(
    Cause.findErrorOption,
    Option.match({
      onNone: () => `\`${name}\` failed`,
      onSome: (error) => error.message,
    })
  );

  const errors = Arr.flatMap(cause.reasons, (reason) => {
    if (Cause.isInterruptReason(reason)) {
      return [];
    }

    return [Cause.isDieReason(reason) ? reason.defect : reason.error.cause];
  });

  const failure = { errors };

  return describeError(
    failure,
    (error) => (error === failure ? message : undefined),
    `To see more, log the error of your own \`${name}\`, or check what it returns.`
  );
};
