import * as Effect from "effect/Effect";

import { TabEvent, TabEvents } from "./tab-events.ts";

const undo = Effect.fnUntraced(function* <E, R>(unseen: {
  readonly name: string;
  readonly takeBack?: Effect.Effect<unknown, E, R>;
  readonly thing: "link" | "sdkKey" | "token";
}) {
  const { name, takeBack, thing } = unseen;
  const { tell } = yield* TabEvents;

  const isKept =
    takeBack === undefined ? true : yield* Effect.isFailure(takeBack);

  yield* tell(TabEvent.Unseen({ isKept, name, thing }));
});

/**
 * Runs a change whose result has a secret to its end, also when the person leaves the component that
 * started it. Nobody can see the secret then, so `takeBack` undoes the change, and the tab says so.
 * Leave `takeBack` out where the secret stops working by itself.
 */
export const takeBackUnseen = <A, E, R, E2 = never, R2 = never>(
  change: Effect.Effect<A, E, R>,
  about: (result: A) => Parameters<typeof undo<E2, R2>>[0]
) =>
  Effect.uninterruptibleMask((restore) =>
    Effect.tap(change, (result) =>
      restore(Effect.void).pipe(Effect.onInterrupt(() => undo(about(result))))
    )
  );
