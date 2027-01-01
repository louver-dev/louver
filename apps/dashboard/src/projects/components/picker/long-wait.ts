import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as Subscription from "effect/ui/Subscription";

import type { FoundRowsSchema } from "./found-rows.ts";

/** For the `subscriptions` of a list: sends the `message` if the person has waited long for the rows. Only then should the list say that they load. */
export const longWait = <M>(isWaiting: boolean, message: M) =>
  isWaiting &&
  Subscription.make(
    "LongWait",
    Stream.as(Stream.fromEffect(Effect.sleep("300 millis")), message)
  );

/** What a list says in place of its rows, and below them. Set `isSlow` after `longWait`. */
export const listNotes = (
  {
    count,
    isAnswered,
    isFailed,
    none,
    problem,
  }: Pick<
    typeof FoundRowsSchema.Type,
    "count" | "isAnswered" | "isFailed" | "none" | "problem"
  >,
  isSlow: boolean
) => {
  const isMissing = !isAnswered && (isSlow || isFailed);

  return {
    none: isMissing ? problem : none,
    status: isMissing || isFailed ? problem : count,
  };
};
