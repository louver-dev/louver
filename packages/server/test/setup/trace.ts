import { Audit } from "@louver/server/audit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Order from "effect/Order";
import * as Record from "effect/Record";
import * as Scheduler from "effect/Scheduler";
import * as Schema from "effect/Schema";
import * as Tracer from "effect/Tracer";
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

/** Lets all fibers take turns after each step, so that requests at the same time overlap. Without it, a fiber runs until it has to wait, and a query on SQLite answers at once. */
export const shortTurns = Layer.succeed(Scheduler.MaxOpsBeforeYield, 1);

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

const isText = Schema.is(Schema.String);

/** The SQL that an effect runs, as the trace of its caller shows it. */
export const statementsOf = Effect.fnUntraced(function* <A, E, R>(
  effect: Effect.Effect<A, E, R>
) {
  const spans: Tracer.NativeSpan[] = [];

  const tracer = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);

      spans.push(span);

      return span;
    },
  });

  yield* Effect.provideService(effect, Tracer.Tracer, tracer);

  return Arr.flatMap(spans, ({ attributes }) => {
    const text = attributes.get("db.query.text");

    return isText(text) ? [text] : [];
  });
});
