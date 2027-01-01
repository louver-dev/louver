import type { ChangeRecord } from "@louver/core/change/step";
import type { SavedFlags } from "@louver/core/saved";
import * as Flag from "@louver/effect/Flag";
import * as Louver from "@louver/effect/Louver";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

export class Flags extends Louver.Service<Flags>()("test/Flags") {}

export const checkout = Flag.boolean("checkout");

export const color = Flag.string("color", { default: "grey" });

export const editor = { id: "17", role: "editor" } as const;

/** A database in the memory of the test. It stores only the next version. */
export const createMemory = () => {
  let saved: SavedFlags | undefined;
  const changes: ChangeRecord[] = [];

  return {
    changes,
    database: {
      load: Effect.sync(() => structuredClone(saved)),
      save: (next: SavedFlags, change: ChangeRecord) =>
        Effect.sync(() => {
          const isNext = next.version === (saved?.version ?? 0) + 1;

          if (isNext) {
            saved = structuredClone(next);

            changes.push(change);
          }

          return isNext;
        }),
    },
  };
};

/** Starts one server of the app. It ends with the scope. */
export const startServer = Effect.fnUntraced(function* <
  Loaded,
  LoadError,
  LoadServices,
  SaveError,
  SaveServices,
>(
  database: {
    readonly load: Effect.Effect<Loaded, LoadError, LoadServices>;
    readonly save: (
      next: SavedFlags,
      change: ChangeRecord
    ) => Effect.Effect<boolean, SaveError, SaveServices>;
  },
  options: { readonly refreshSeconds?: number } = {}
) {
  const context = yield* Layer.build(Flags.layer({ database, ...options }));

  return {
    ...Context.get(context, Flags),
    ...Context.get(context, Flags.Changes),
  };
});

/** Runs an effect that sleeps, on the clock of the test. */
export const passTime = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(effect);

    yield* TestClock.adjust("1 hour");

    return yield* Fiber.join(fiber);
  });
