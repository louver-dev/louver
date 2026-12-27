import { assert, describe, it } from "@effect/vitest";
import { Secrets } from "@louver/server/secrets";
import * as Effect from "effect/Effect";

describe(Secrets, () => {
  it.effect("hashes a secret the same way in each release", () =>
    Effect.gen(function* () {
      const { hash } = yield* Secrets;

      const digest = yield* hash("abc");

      assert.strictEqual(
        digest,
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
      );
    }).pipe(Effect.provide(Secrets.layer))
  );
});
