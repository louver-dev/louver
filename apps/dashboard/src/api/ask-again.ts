import { SameSchema } from "@louver/contracts/list/answer";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import type * as Query from "effect/ui/Query";
import * as UiRpc from "effect/ui/UiRpc";

import { LouverClient } from "./services/louver-client.ts";

/** An answer that the server can call the same later. */
export interface AgainAnswer {
  /** Names what the server answered. An answer that the server never calls the same has none. */
  readonly digest?: string;
  /** The state of the project that the answer is about. */
  readonly version?: string;
}

/** What the server says instead of an answer that the page has already. An answer about a project has its `version`. */
export type Same =
  | { readonly _tag: "Same" }
  | { readonly _tag: "Same"; readonly version: string };

const isSame = Schema.is(SameSchema);

/**
 * Asks the server for something that the page may have already. `held` reads that, and `ask` sends
 * its digest to the server as `known`. So an answer without a change is small. Then the page keeps
 * what it has, with the new version of the project if there is one.
 */
export const askAgain = Effect.fnUntraced(function* <
  A extends AgainAnswer,
  B,
  E,
  R,
  R2,
>(
  held: Effect.Effect<AsyncResult.AsyncResult<A, unknown>, never, R2>,
  ask: (known: { readonly known?: string }) => Effect.Effect<B | Same, E, R>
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

  return { ...known, ...Struct.omit(answer, ["_tag"]) };
});

/** Makes the fetcher of a query that sends its question to the server as it is. `held` reads what the page has already, and `ask` gets the question together with the digest of that. */
export const askWithKnown = <
  Question extends object,
  A extends AgainAnswer,
  B,
  E,
  E2,
>(
  held: (
    question: Question
  ) => Effect.Effect<AsyncResult.AsyncResult<A, E2>, never, Query.Cache>,
  ask: (
    client: Effect.Success<typeof LouverClient>,
    request: Question & { readonly known?: string }
  ) => Effect.Effect<B | Same, E>
) =>
  Effect.map(
    LouverClient,
    (client) => (question: Question) =>
      askAgain(held(question), (known) =>
        UiRpc.wrap(ask(client, { ...question, ...known }))
      )
  );
