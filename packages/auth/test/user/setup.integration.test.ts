import { assert } from "@effect/vitest";
import { AuthSecret } from "@louver/auth/auth-secret";
import { Setup } from "@louver/auth/setup";
import { onEachDatabase, onSqlite } from "@louver/server/test-databases";
import { outcomeOf } from "@louver/server/test-shop";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Str from "effect/String";
import * as TestClock from "effect/testing/TestClock";

import { newUser, openBrowser, password } from "#test/setup/installation.ts";
import { Log, setupCodes } from "#test/setup/log.ts";
import { Installation, InstallationWithOwner } from "#test/setup/node.ts";

const setupWith = (letter: string) =>
  Setup.layer.pipe(
    Layer.provide(AuthSecret.layer(Redacted.make(Str.repeat(letter, 32)))),
    Layer.fresh
  );

const codeAfterStart = Effect.fnUntraced(
  function* (letter: string) {
    yield* Layer.build(setupWith(letter));

    return yield* setupCodes;
  },
  Effect.provide(Layer.fresh(Log.layer))
);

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
        ["", Str.repeat("0", 32), Str.slice(code, 1), `${code}0`],
        setUpWith,
        { concurrency: 1 }
      );

      const codesInLog = yield* setupCodes;
      const isDoneAfterGuesses = yield* rpc("setup.isDone", undefined);

      assert.deepStrictEqual(new Set(guesses), new Set(["WrongSetupCode"]));

      assert.deepStrictEqual(codesInLog, [code, code]);

      assert.isFalse(isDoneAfterGuesses);

      const outcomes = yield* Effect.replicateEffect(
        setUpWith(` ${code}\n`),
        2,
        {
          concurrency: "unbounded",
        }
      );

      const isDoneAfterSetup = yield* rpc("setup.isDone", undefined);
      const secondSetup = yield* setUpWith(code);

      assert.sameMembers(outcomes, ["AlreadySetUp", "Success"]);

      assert.isTrue(isDoneAfterSetup);

      assert.strictEqual(secondSetup, "AlreadySetUp");
    })
  );
});

onSqlite(Installation, (it) => {
  it.effect("the code stays the same until the secret changes", () =>
    Effect.gen(function* () {
      const [first] = yield* codeAfterStart("a");
      const [again] = yield* codeAfterStart("a");
      const [other] = yield* codeAfterStart("b");

      assert.isDefined(first);

      assert.strictEqual(again, first);

      assert.notStrictEqual(other, first);
    })
  );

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

      const afterMinute = yield* codesInLog;

      assert.strictEqual(atFirst, 2);

      assert.strictEqual(afterMinute, 3);
    }).pipe(
      Effect.provide(
        setupWith("a").pipe(
          Layer.provideMerge(Layer.fresh(Log.layer)),
          Layer.provideMerge(TestClock.layer())
        )
      )
    )
  );
});

onSqlite(InstallationWithOwner, (it) => {
  it.effect("with an owner, the log has no code", () =>
    Effect.gen(function* () {
      const codes = yield* codeAfterStart("a");

      assert.deepStrictEqual(codes, []);
    })
  );
});
