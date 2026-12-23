import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";

const entry = `${import.meta.dirname}/../../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "Durable Object",
  (it) => {
    it.effect.each([
      "a new user joins with a link and signs in",
      "one of two browsers with the same link sets the password",
      "one owner stays when both leave at the same time",
    ])("%s", (test) =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        assert.strictEqual(yield* run(test), "");
      })
    );
  }
);
