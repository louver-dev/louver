import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";

const entry = `${import.meta.dirname}/../../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "Durable Object",
  (it) => {
    it.effect("finds the names of more people than a query can take", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;
        const failure = yield* run("names of many people");

        assert.strictEqual(failure, "");
      })
    );
  }
);
