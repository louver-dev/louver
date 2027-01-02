import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";

const entry = `${import.meta.dirname}/../../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "Durable Object",
  (it) => {
    it.effect.each([
      ["one of two browsers with the same link sets the password", "link"],
      [
        "the code of an app starts a session",
        "code of two-factor authentication",
      ],
      ["an assistant gets its tokens and refreshes them", "assistant"],
    ] as const)("%s", ([, test]) =>
      Effect.gen(function* () {
        const run = yield* Workerd;
        const failure = yield* run(test);

        assert.strictEqual(failure, "");
      })
    );
  }
);
