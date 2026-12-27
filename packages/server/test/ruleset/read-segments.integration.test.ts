import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";

const entry = `${import.meta.dirname}/../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "a flag in a Durable Object",
  (it) => {
    it.effect("can have a rule for each of many segments", () =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        const failure = yield* run("many segments");

        assert.strictEqual(failure, "");
      })
    );
  }
);
