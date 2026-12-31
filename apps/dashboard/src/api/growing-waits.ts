import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";

/** Waits about a second at first, and later about 30 seconds each time. Each page waits a little longer or shorter, so that not all come back in the same moment. The waits are whole milliseconds, like the timers of a browser. */
export const growingWaits = Schedule.min([
  Schedule.exponential("1 second"),
  Schedule.spaced("30 seconds"),
]).pipe(
  Schedule.jittered,
  Schedule.modifyDelay(({ duration }) =>
    Effect.succeed(Duration.millis(Math.round(Duration.toMillis(duration))))
  )
);
