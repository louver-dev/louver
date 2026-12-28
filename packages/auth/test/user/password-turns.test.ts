import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";

import {
  PasswordTurns,
  onePasswordAtATime,
} from "../../src/user/password-turns.ts";

const several = Arr.range(1, 5);

it.effect("one password at a time gets its turn", () =>
  Effect.gen(function* () {
    const takeTurn = yield* PasswordTurns;
    const active = yield* Ref.make(0);

    const work = Effect.gen(function* () {
      const together = yield* Ref.updateAndGet(active, Num.increment);

      yield* Effect.repeat(Effect.yieldNow, { times: 50 });

      yield* Ref.update(active, Num.decrement);

      return together;
    });

    const counts = yield* Effect.all(
      Arr.map(several, () => takeTurn(work)),
      { concurrency: "unbounded" }
    );

    assert.deepStrictEqual(
      counts,
      Arr.map(several, () => 1)
    );
  }).pipe(Effect.provide(onePasswordAtATime))
);

it.effect("passwords get their turn in the order in which they came", () =>
  Effect.gen(function* () {
    const takeTurn = yield* PasswordTurns;
    const order = yield* Ref.make<readonly number[]>([]);
    const gate = yield* Deferred.make();

    const first = yield* gate.pipe(
      Deferred.await,
      takeTurn,
      Effect.forkChild({ startImmediately: true })
    );

    const others = yield* Effect.forEach(
      several,
      (index) =>
        order.pipe(
          Ref.update(Arr.append(index)),
          takeTurn,
          Effect.forkChild({ startImmediately: true })
        ),
      { concurrency: 1 }
    );

    yield* Deferred.succeed(gate, undefined);

    yield* Fiber.joinAll([first, ...others]);

    const finished = yield* Ref.get(order);

    assert.deepStrictEqual(finished, several);
  }).pipe(Effect.provide(onePasswordAtATime))
);

it.effect("the next password waits for the hash of a request that left", () =>
  Effect.gen(function* () {
    const takeTurn = yield* PasswordTurns;
    const order = yield* Ref.make<readonly string[]>([]);
    const gate = yield* Deferred.make();
    const finish = (name: string) => Ref.update(order, Arr.append(name));

    const first = yield* gate.pipe(
      Deferred.await,
      Effect.andThen(finish("first")),
      takeTurn,
      Effect.forkChild({ startImmediately: true })
    );

    const second = yield* finish("second").pipe(
      takeTurn,
      Effect.forkChild({ startImmediately: true })
    );

    const leaving = yield* first.pipe(
      Fiber.interrupt,
      Effect.forkChild({ startImmediately: true })
    );

    yield* Effect.repeat(Effect.yieldNow, { times: 50 });

    yield* Deferred.succeed(gate, undefined);

    yield* Fiber.joinAll([leaving, second]);

    const finished = yield* Ref.get(order);

    assert.deepStrictEqual(finished, ["first", "second"]);
  }).pipe(Effect.provide(onePasswordAtATime))
);
