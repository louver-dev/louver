import * as Arr from "effect/Array";
import * as Cause from "effect/Cause";

/** Everything that was thrown or failed, in order. An interruption is neither. */
export const thrownIn = (cause: Cause.Cause<unknown>) =>
  Arr.flatMap(cause.reasons, (reason) => {
    if (Cause.isInterruptReason(reason)) {
      return [];
    }

    return [Cause.isDieReason(reason) ? reason.defect : reason.error];
  });
