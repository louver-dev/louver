import { assert, describe, it } from "@effect/vitest";
import { hashOf } from "@louver/core/saved/sdk-key";
import type * as Louver from "@louver/effect/Louver";
import * as LouverError from "@louver/effect/LouverError";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";
import * as Redacted from "effect/Redacted";
import * as Scheduler from "effect/Scheduler";

import { checkout, color, createMemory, startServer } from "#test/setup/app.ts";

describe("an SDK key", () => {
  it.effect("is saved only as a hash", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as } = yield* startServer(database);

      const key = yield* as({ id: "1", role: "admin" }).createSdkKey({
        kind: "client",
        name: "Web",
      });

      const hash = yield* Effect.promise(() =>
        key.pipe(Redacted.value, hashOf)
      );

      const saved = yield* database.load;
      const [savedKey] = Record.values(saved?.sdkKeys ?? {});

      assert.strictEqual(savedKey?.hash, hash);

      assert.strictEqual(savedKey?.createdAt, "1970-01-01T00:00:00.000Z");
    })
  );
});

describe("an admin who deletes a user with options that do not fit", () => {
  it.effect.each<{
    readonly options: Parameters<Louver.Editor["deleteUser"]>[1];
  }>([
    // @ts-expect-error This is the kind and not an object with it.
    { options: "device" },
    // @ts-expect-error This is the list and not an object with it.
    { options: ["userId"] },
    // @ts-expect-error The name of the option is wrong.
    { options: { kinds: "device" } },
    { options: { kind: "" } },
    // @ts-expect-error This is a number and not a text.
    { options: { kind: 3 } },
    // @ts-expect-error This is nothing and not a text.
    { options: { kind: null } },
    // @ts-expect-error This is a text and not a list.
    { options: { attributes: "userId" } },
    // @ts-expect-error This is nothing and not a list.
    { options: { attributes: null } },
    // @ts-expect-error This is nothing, for example because a setting is missing.
    { options: null },
  ])("gets an error, and nothing is deleted: $options", ({ options }) =>
    Effect.gen(function* () {
      const { changes, database } = createMemory();
      const { as } = yield* startServer(database);
      const admin = as({ id: "1", role: "admin" });

      yield* admin.turnOn(checkout, {
        users: ["ada"],
        where: [{ user: "ada" }, { userId: "ada" }],
      });

      const before = yield* database.load;
      const error = yield* Effect.flip(admin.deleteUser("ada", options));
      const after = yield* database.load;

      assert.instanceOf(error, LouverError.InvalidChange);

      assert.deepStrictEqual(after, before);

      assert.lengthOf(changes, 1);
    })
  );
});

describe("an admin who deletes the key of a device", () => {
  it.effect("keeps the user, also if the options change before it runs", () =>
    Effect.gen(function* () {
      const { database } = createMemory();
      const { as, get } = yield* startServer(database);
      const admin = as({ id: "1", role: "admin" });
      const options = { kind: "device" };

      yield* admin.turnOn(checkout, { users: ["ada"] });

      const deletion = admin.deleteUser("ada", options);

      options.kind = "user";

      yield* deletion;

      const value = yield* get(checkout, { user: { key: "ada" } });

      assert.isTrue(value);
    })
  );
});

describe("calls at the same moment", () => {
  it.effect.each([1, 2, 3, 5, 2048])(
    "are stored in their order, also if each fiber pauses after %s steps",
    (steps) =>
      Effect.gen(function* () {
        const { changes, database } = createMemory();
        const { as } = yield* startServer(database);
        const admin = as({ id: "1", role: "admin" });

        yield* Effect.all(
          [
            admin.createSdkKey({ kind: "client", name: "Web" }),
            admin.turnOff(checkout),
            admin.turnOn(checkout),
            admin.changeSegment("testers", (segment) => segment),
            admin.deleteFlag(checkout),
            admin.serve(color, "red"),
          ],
          { concurrency: "unbounded" }
        ).pipe(Effect.provideService(Scheduler.MaxOpsBeforeYield, steps));

        const order = Arr.flatMap(changes, ({ changed }) =>
          Arr.map(changed, ({ how, what }) => `${how} ${what}`)
        );

        assert.deepStrictEqual(order, [
          "added sdkKey",
          "added flag",
          "changed flag",
          "added segment",
          "deleted flag",
          "added flag",
        ]);
      })
  );
});
