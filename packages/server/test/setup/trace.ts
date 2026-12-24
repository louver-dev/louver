import { Audit } from "@louver/server/audit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";
import * as Record from "effect/Record";
import type * as Schema from "effect/Schema";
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

/** Keeps each transaction open for 50 ms, so that concurrent transactions overlap. */
export const holdTransactionsOpen = Layer.succeed(Audit, {
  record: () => Effect.sleep("50 millis"),
});

export const step = <E, R>(
  action: string,
  args: readonly Schema.Json[],
  run: Effect.Effect<string, E, R>
) => Effect.map(run, (outcome) => ({ action, args, outcome }) satisfies Step);

/** Records steps as a trace for a Spock model that has an `outcome`. `together` runs steps concurrently and records the state after the last step. */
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

    for (const [index, { action, args, outcome }] of Arr.sort(
      done,
      successFirst
    ).entries()) {
      const isLast = index === done.length - 1;

      trace.step(action, args, isLast ? { ...state, outcome } : { outcome });
    }
  });

  const strictly = {
    maxStutters: 0,
    requireFields: [...Record.keys(start), "outcome"],
  };

  return { strictly, together, trace };
});
