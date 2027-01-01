import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";

import { DailyCleanUp } from "#auth/daily-clean-up.ts";
import { Mails } from "#auth/mails/mails.ts";

type Part = "clean-up" | "mails";

const shared = (set: (time: Date) => Effect.Effect<void>) => {
  const times = new Map<Part, Date>();

  const ask = (part: Part, time: Date) => {
    times.set(part, time);

    return set(Arr.reduce([...times.values()], time, Order.min(Order.Date)));
  };

  return {
    reset: Effect.sync(() => {
      times.clear();
    }),
    wakeAt: (part: Part) => (time: Date) =>
      Effect.suspend(() => ask(part, time)),
  };
};

/** Lets the parts of Louver share the one alarm of a Durable Object. It goes off at the earliest time that a part asked for. */
export class Alarm extends Context.Service<
  Alarm,
  {
    /** Forgets all times. After that, each part has to ask again. */
    readonly reset: Effect.Effect<void>;
    /** Asks for a time. It replaces the time that the same part asked for before. */
    readonly wakeAt: (part: Part) => (time: Date) => Effect.Effect<void>;
  }
>()("@louver/auth/alarm") {
  /** `set` replaces the time of the alarm. */
  static readonly layer = (set: (time: Date) => Effect.Effect<void>) =>
    Layer.sync(this, () => shared(set));
}

/** What Louver does when the alarm goes off: it sends the mails that are due, and cleans up once a day. Each of them asks for its next time if there is one. */
export const doWhatIsDue = Effect.gen(function* () {
  const { reset } = yield* Alarm;
  const { run: cleanUp } = yield* DailyCleanUp;
  const { sendDue } = yield* Mails;

  yield* reset;

  yield* sendDue;

  yield* cleanUp;
});
