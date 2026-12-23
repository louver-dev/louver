import { Audit } from "@louver/server/audit";
import type { Schema } from "effect";
import { Effect, Layer, Order } from "effect";
import { createTrace } from "vitest-spock";

interface Step {
  readonly action: string;
  readonly args: readonly Schema.Json[];
  readonly outcome: string;
}

const successFirst = Order.mapInput(
  Order.Boolean,
  ({ outcome }: Step) => outcome !== "Success"
);

/** Gives transactions the time to meet, because each one waits before it commits. */
export const holdTransactionsOpen = Layer.succeed(Audit, {
  record: () => Effect.sleep("50 millis"),
});

export const step = <E, R>(
  action: string,
  args: readonly Schema.Json[],
  run: Effect.Effect<string, E, R>
) => Effect.map(run, (outcome) => ({ action, args, outcome }) satisfies Step);

/** Records what the code does, to compare it with a Spock model that has an `outcome`. `together` runs steps at the same time, so only the state after the last of them is known. */
export const recordSteps = Effect.fnUntraced(function* <
  State extends Readonly<Record<string, Schema.Json>>,
  E,
  R,
>(observe: Effect.Effect<State, E, R>) {
  const start = yield* observe;
  const trace = createTrace({ ...start, outcome: "Success" });

  const together = Effect.fnUntraced(function* (
    ...steps: readonly Effect.Effect<Step>[]
  ) {
    const done = yield* Effect.all(steps, { concurrency: "unbounded" });
    const state = yield* observe;

    for (const [index, { action, args, outcome }] of done
      .toSorted(successFirst)
      .entries()) {
      const isLast = index === done.length - 1;

      trace.step(action, args, isLast ? { ...state, outcome } : { outcome });
    }
  });

  const strictly = {
    maxStutters: 0,
    requireFields: [...Object.keys(start), "outcome"],
  };

  return { strictly, together, trace };
});
