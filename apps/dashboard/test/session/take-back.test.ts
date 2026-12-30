import { assert, describe, it } from "@effect/vitest";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import { Unreachable } from "#dashboard/domain/session/unreachable.ts";
import { TabEvent, TabEvents } from "#dashboard/session/tab-events.ts";
import { takeBackUnseen, tellUnsaved } from "#dashboard/session/take-back.ts";

type Change = Effect.Effect<string, Unreachable | Unauthorized>;

const helpers: Record<
  "takeBackUnseen" | "tellUnsaved",
  (change: Change) => Change
> = {
  takeBackUnseen: (change) =>
    takeBackUnseen(change, (name) => ({ name, thing: "token" })),
  tellUnsaved,
};

const toldAfter = Effect.fnUntraced(function* (
  helper: keyof typeof helpers,
  options: {
    readonly failure: Unreachable | Unauthorized;
    readonly hasLeft: boolean;
  }
) {
  const answer = yield* Deferred.make<string, Unreachable | Unauthorized>();
  const told = yield* Ref.make<readonly (typeof TabEvent.Type)[]>([]);

  const change = yield* helpers[helper](Deferred.await(answer)).pipe(
    Effect.provideService(TabEvents, {
      all: Stream.empty,
      tell: (event) => Ref.update(told, (before) => [...before, event]),
    }),
    Effect.forkChild({ startImmediately: true })
  );

  if (options.hasLeft) {
    yield* Fiber.interrupt(change).pipe(
      Effect.forkChild({ startImmediately: true })
    );
  }

  yield* Deferred.fail(answer, options.failure);

  yield* Fiber.await(change);

  return yield* Ref.get(told);
});

const both = ["takeBackUnseen", "tellUnsaved"] as const;

describe("a change that failed", () => {
  it.effect.each(both)(
    "is news for the tab after the person left, with %s",
    (helper) =>
      Effect.gen(function* () {
        const told = yield* toldAfter(helper, {
          failure: new Unreachable(),
          hasLeft: true,
        });

        assert.deepStrictEqual(told, [TabEvent.Unsaved()]);
      })
  );

  it.effect.each(both)(
    "is no news while the person is still there, with %s",
    (helper) =>
      Effect.gen(function* () {
        const told = yield* toldAfter(helper, {
          failure: new Unreachable(),
          hasLeft: false,
        });

        assert.deepStrictEqual(told, []);
      })
  );

  it.effect.each(both)(
    "is no news when the session is over, with %s",
    (helper) =>
      Effect.gen(function* () {
        const told = yield* toldAfter(helper, {
          failure: new Unauthorized(),
          hasLeft: true,
        });

        assert.deepStrictEqual(told, []);
      })
  );
});
