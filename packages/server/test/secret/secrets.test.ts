import { assert, describe, it } from "@effect/vitest";
import { secretPrefixes, withoutSecrets } from "@louver/contracts/secret";
import { Secrets } from "@louver/server/secrets";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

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

  it.effect.each([
    { format: /^louver_client_[\w-]{43}$/u, kind: "client" },
    { format: /^louver_server_[\w-]{43}$/u, kind: "server" },
    { format: /^louver_token_[\w-]{43}$/u, kind: "token" },
  ] as const)("creates a $kind secret in its format", ({ format, kind }) =>
    Effect.gen(function* () {
      const { create } = yield* Secrets;
      const { secret } = yield* create(kind);

      assert.match(Redacted.value(secret), format);
    }).pipe(Effect.provide(Secrets.layer))
  );

  it.effect.prop(
    "creates secrets of which a search keeps only the last characters",
    {
      after: Schema.String,
      before: Schema.String,
      kind: Schema.Literals(Struct.keys(secretPrefixes)),
    },
    ({ after, before, kind }) =>
      Effect.gen(function* () {
        const { create } = yield* Secrets;
        const { lastCharacters, secret } = yield* create(kind);

        assert.strictEqual(
          withoutSecrets(`${before}${Redacted.value(secret)}${after}`),
          lastCharacters
        );
      }).pipe(Effect.provide(Secrets.layer))
  );
});
