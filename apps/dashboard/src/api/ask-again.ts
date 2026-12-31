import { SamePageSchema } from "@louver/contracts/flag/list/answer";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

/** An answer that the server can call the same later. */
export interface AgainAnswer {
  /** Names what the server answered. An answer that the server never calls the same has none. */
  readonly digest?: string;
  readonly version: string;
}

const isSame = Schema.is(SamePageSchema);

/**
 * Asks the server for something that the page may have already. `held` reads that, and `ask` sends
 * its digest to the server as `known`. So an answer without a change is small. Then the page keeps
 * what it has, with the new version of the project.
 */
export const askAgain = Effect.fnUntraced(function* <
  A extends AgainAnswer,
  E,
  R,
  R2,
>(
  held: Effect.Effect<AsyncResult.AsyncResult<A, unknown>, never, R2>,
  ask: (known: {
    readonly known?: string;
  }) => Effect.Effect<A | typeof SamePageSchema.Type, E, R>
) {
  const before = yield* Effect.map(held, AsyncResult.value);

  const answer = yield* ask(
    before.pipe(
      Option.flatMapNullishOr(({ digest }) => digest),
      Option.match({ onNone: () => ({}), onSome: (known) => ({ known }) })
    )
  );

  if (!isSame(answer)) {
    return answer;
  }

  const known = yield* before.pipe(Effect.fromOption, Effect.orDie);

  return { ...known, version: answer.version };
});
