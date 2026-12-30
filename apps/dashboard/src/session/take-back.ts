import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";

import { TabEvent, TabEvents } from "./tab-events.ts";

const undo = Effect.fnUntraced(function* <E, R>(unseen: {
  readonly name?: string;
  readonly takeBack?: Effect.Effect<unknown, E, R>;
  readonly thing: (typeof TabEvent.cases.Unseen.Type)["thing"];
}) {
  const { name = "", takeBack, thing } = unseen;
  const { tell } = yield* TabEvents;

  const isKept =
    takeBack === undefined ? true : yield* Effect.isFailure(takeBack);

  yield* tell(TabEvent.Unseen({ isKept, name, thing }));
});

const sayUnsaved = Effect.flatMap(TabEvents, ({ tell }) =>
  tell(TabEvent.Unsaved())
);

/** Lets the tab say that a change did not work, after the person closed the dialog that made it. */
export const SayUnsaved = Command.make("session/SayUnsaved", {}, () =>
  Effect.as(sayUnsaved, Component.noop)
);

type Restore = Parameters<Parameters<typeof Effect.uninterruptibleMask>[0]>[0];

const whenLeft = <E, R>(restore: Restore, follow: Effect.Effect<void, E, R>) =>
  restore(Effect.void).pipe(Effect.onInterrupt(() => follow));

const tellFailure =
  (restore: Restore) =>
  <A, E, R>(change: Effect.Effect<A, E, R>) =>
    Effect.tapError(change, (failure) =>
      Predicate.isTagged(failure, "Unauthorized")
        ? Effect.void
        : whenLeft(restore, sayUnsaved)
    );

/**
 * Runs a change to its end, also when the person leaves the component that started it. Nobody can
 * see there that it failed then, so the tab says so, unless the session is over: then the workspace
 * leads to the sign-in.
 */
export const tellUnsaved = <A, E, R>(change: Effect.Effect<A, E, R>) =>
  Effect.uninterruptibleMask((restore) => tellFailure(restore)(change));

/**
 * Does the same as `tellUnsaved` for a change whose result has a secret. Nobody can see the secret
 * after the person left, so `takeBack` undoes the change, and the tab says so. Leave `takeBack` out
 * where the secret stops working by itself, or where nothing can undo the change.
 */
export const takeBackUnseen = <A, E, R, E2 = never, R2 = never>(
  change: Effect.Effect<A, E, R>,
  about: (result: A) => Parameters<typeof undo<E2, R2>>[0]
) =>
  Effect.uninterruptibleMask((restore) =>
    change.pipe(
      tellFailure(restore),
      Effect.tap((result) => whenLeft(restore, undo(about(result))))
    )
  );
