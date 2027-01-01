import { assert } from "@effect/vitest";
import { onSqlite } from "@louver/server/test-databases";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import { Owner, invite } from "#test/setup/installation.ts";
import { InstallationWithOwner } from "#test/setup/node.ts";

onSqlite(
  InstallationWithOwner.pipe(Layer.provideMerge(TestClock.layer())),
  (it) => {
    it.effect("an entry has the time of the change", () =>
      Effect.gen(function* () {
        const { rpc } = yield* Owner;

        yield* TestClock.adjust("1234567 millis");

        yield* invite();

        yield* TestClock.adjust("1 hour");

        const [entry] = yield* rpc("auditLog.ofInstallation", {
          subjects: ["user"],
        });

        assert.strictEqual(
          entry?.createdAt.toISOString(),
          "1970-01-01T00:20:34.567Z"
        );
      })
    );
  }
);
