import { assert, describe, it } from "@effect/vitest";
import { TooManyAttributes } from "@louver/contracts/sdk/contexts";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Num from "effect/Number";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import { describedIn } from "#api/sdk/described-in.ts";

const plans = '{"user":{"plan":["free","pro"]}}';

const listOf = (length: number) =>
  `{"user":{"plan":["${Arr.join(Arr.replicate("a", length), "")}"]}}`;

const openFor = Effect.fnUntraced(function* (
  text: Parameters<typeof describedIn>[0]["text"],
  store: (time: number) => ReturnType<Parameters<typeof describedIn>[1]>
) {
  const times = yield* Ref.make(0);
  const problems = yield* Ref.make(Arr.empty<string>());

  yield* describedIn({ text }, () =>
    Ref.updateAndGet(times, Num.increment).pipe(Effect.flatMap(store))
  ).pipe(
    Stream.unwrap,
    Stream.runForEach((problem) => Ref.update(problems, Arr.append(problem))),
    Effect.forkScoped
  );

  yield* TestClock.adjust("2 days");

  return { problems: yield* Ref.get(problems), times: yield* Ref.get(times) };
});

describe("the description in a request for the rules", () => {
  it.effect.each([plans, listOf(256)])(
    "is stored at once, and again each day while the app is connected",
    (body) =>
      Effect.gen(function* () {
        const { problems, times } = yield* openFor(
          Effect.succeed(body),
          () => Effect.void
        );

        assert.strictEqual(times, 3);

        assert.deepStrictEqual(problems, []);
      })
  );

  it.effect.each([
    "",
    '{"user":{"seats":"integer"}}',
    '{"user":{"plan":[]}}',
    '{"user":{"key":"text"}}',
    listOf(257),
  ])("is a problem that the app hears once if it is wrong", (body) =>
    Effect.gen(function* () {
      const { problems, times } = yield* openFor(
        Effect.succeed(body),
        () => Effect.void
      );

      assert.strictEqual(times, 0);

      assert.lengthOf(problems, 1);

      assert.include(problems[0], "cannot read the description");
    })
  );

  it.effect.each([
    { failure: new TooManyAttributes(), problem: "too many attributes" },
    { failure: Effect.die("no database"), problem: "could not store" },
  ])("can work a day later after `$problem`", ({ failure, problem }) =>
    Effect.gen(function* () {
      const { problems, times } = yield* openFor(
        Effect.succeed(plans),
        (time) => (time === 1 ? failure : Effect.void)
      );

      assert.strictEqual(times, 3);

      assert.lengthOf(problems, 1);

      assert.include(problems[0], problem);
    })
  );
});
