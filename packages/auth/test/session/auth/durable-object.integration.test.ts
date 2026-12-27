import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";

const entry = `${import.meta.dirname}/../../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "Durable Object",
  (it) => {
    it.effect("one of two browsers with the same link sets the password", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;
        const failure = yield* run("link");

        assert.strictEqual(failure, "");
      })
    );
  }
);
