import { assert, describe, it } from "@effect/vitest";
import { hashOf } from "@louver/core/saved/sdk-key";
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
