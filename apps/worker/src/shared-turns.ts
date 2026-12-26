import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Scheduler from "effect/Scheduler";

/** Runs the waiting tasks of all requests with one timer. workerd refuses more than 10,000 timers, and after a change each open stream has tasks that wait. */
export const SharedTurns = Layer.sync(Scheduler.Scheduler, () => {
  const waiting = new Set<() => void>();
  let isPlanned = false;

  const takeTurn = () => {
    isPlanned = false;

    for (const task of Arr.fromIterable(waiting)) {
      if (waiting.delete(task)) {
        task();
      }
    }
  };

  return new Scheduler.MixedScheduler("async", (task) => {
    waiting.add(task);

    if (!isPlanned) {
      isPlanned = true;

      setImmediate(takeTurn);
    }

    return () => {
      waiting.delete(task);
    };
  });
});
