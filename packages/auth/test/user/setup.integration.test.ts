import { assert } from "@effect/vitest";
import { Setup } from "@louver/auth/setup";
import { onEachDatabase, onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as TestClock from "effect/testing/TestClock";

import { newUser, openBrowser, password } from "../setup/installation.ts";
import { Log, setupCodes } from "../setup/log.ts";
import { Installation, InstallationWithOwner } from "../setup/node.ts";

const codeAfterStart = (secret: string) =>
  Effect.gen(function* () {
    yield* Layer.build(Layer.fresh(Setup.layer(Redacted.make(secret))));

    return yield* setupCodes;
  }).pipe(Effect.provide(Layer.fresh(Log.layer)));

const NewInstallation = Installation.pipe(Layer.provideMerge(Log.layer));

onEachDatabase(NewInstallation, (it) => {
  it.effect("only the code from the log creates the first user, and once", () =>
    Effect.gen(function* () {
      const { rpc } = yield* openBrowser();
      const [code = ""] = yield* setupCodes;

      const setUpWith = (attempt: string) =>
        Effect.flatMap(newUser, (user) =>
          outcomeOf(
            rpc("setup.run", {
              ...user,
              code: Redacted.make(attempt),
              password,
            })
          )
        );

      const guesses = yield* Effect.forEach(
        ["", "0".repeat(32), code.slice(1), `${code}0`],
        setUpWith,
        { concurrency: 1 }
      );

      assert.deepStrictEqual(new Set(guesses), new Set(["WrongSetupCode"]));
      assert.deepStrictEqual(yield* setupCodes, [code, code]);
      assert.isFalse(yield* rpc("setup.isDone", undefined));

      const outcomes = yield* Effect.replicateEffect(
        setUpWith(` ${code}\n`),
        2,
        {
          concurrency: "unbounded",
        }
      );

      assert.sameMembers(outcomes, ["AlreadySetUp", "Success"]);
      assert.isTrue(yield* rpc("setup.isDone", undefined));
      assert.strictEqual(yield* setUpWith(code), "AlreadySetUp");
    })
  );
});

onEachDatabase(Installation, (it) => {
  it.effect("the code stays the same until the secret changes", () =>
    Effect.gen(function* () {
      const [first] = yield* codeAfterStart("a".repeat(32));
      const [again] = yield* codeAfterStart("a".repeat(32));
      const [other] = yield* codeAfterStart("b".repeat(32));

      assert.isDefined(first);
      assert.strictEqual(again, first);
      assert.notStrictEqual(other, first);
    })
  );
});

onSqlite(Installation, (it) => {
  it.effect("wrong codes log the code again at most once a minute", () =>
    Effect.gen(function* () {
      const { run } = yield* Setup;
      const user = { ...(yield* newUser), password };
      const wrong = Effect.flip(run({ ...user, code: Redacted.make("wrong") }));
      const codesInLog = Effect.map(setupCodes, ({ length }) => length);

      yield* Effect.replicateEffect(wrong, 3);
      const atFirst = yield* codesInLog;
      yield* TestClock.adjust("1 minute");
      yield* Effect.replicateEffect(wrong, 3);

      assert.strictEqual(atFirst, 2);
      assert.strictEqual(yield* codesInLog, 3);
    }).pipe(
      Effect.provide(
        Layer.fresh(Setup.layer(Redacted.make("a".repeat(32)))).pipe(
          Layer.provideMerge(Layer.fresh(Log.layer)),
          Layer.provideMerge(TestClock.layer())
        )
      )
    )
  );
});

onEachDatabase(InstallationWithOwner, (it) => {
  it.effect("with an owner, the log has no code", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* codeAfterStart("a".repeat(32)), []);
    })
  );
});
