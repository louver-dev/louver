import { assert, layer as withLayer } from "@effect/vitest";
import { Workerd } from "@louver/db/test-workerd";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";

const entry = `${import.meta.dirname}/../../setup/durable-object.ts`;

withLayer(Workerd.layer(entry), { excludeTestServices: true })(
  "the deletion of a key in a Durable Object",
  (it) => {
    it.effect.each([
      { test: "many versions with a key", when: "between its steps" },
      { test: "long lists with longer keys", when: "while it searches" },
    ])("lets other requests in $when", ({ test }) =>
      Effect.gen(function* () {
        const run = yield* Workerd;

        const failure = yield* Effect.raceFirst(
          run(test),
          run("another request", test).pipe(
            Effect.forkChild,
            Effect.repeat(Schedule.spaced("5 millis"))
          )
        );

        assert.strictEqual(failure, "");
      })
    );
  }
);
